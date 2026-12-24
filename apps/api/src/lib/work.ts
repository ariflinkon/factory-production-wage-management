import { z } from "zod";
import { addDays, pickRate, weekday, type RateCard } from "@k/core";
import type { Tx } from "@k/db";
import { conflict, Fail, notFound, zDate, zId, zQty, bad, type Ctx } from "./http.ts";
import { settingsOf } from "./setup.ts";
import { openPeriod } from "./ledger.ts";
import { notify } from "./notify.ts";

export const zWork = z.object({
  id: zId, date: zDate, workerId: zId.nullish(), teamId: zId.nullish(), productId: zId, stepId: zId, size: z.string().max(20).nullish(), lotId: zId.nullish(), bundleId: zId.nullish(), bundleCode: z.string().max(30).nullish(),
  goodM: zQty, rejectM: zQty.default(0), repairM: zQty.default(0), rejectReason: z.enum(["worker", "material", "machine", "other"]).nullish(), kind: z.enum(["work", "repair"]).default("work"),
  minutes: z.number().int().min(0).max(1440).nullish(), note: z.string().max(300).nullish(), source: z.enum(["app", "qr", "grid", "worker"]).default("app"), deviceAt: z.string().max(40).nullish(), confirm: z.boolean().default(false),
});
export type WorkIn = z.infer<typeof zWork>;

export async function rateCards(tx: Tx): Promise<(RateCard & { repairRateE4: number | null })[]> {
  return (await tx.rateCard.findMany({ where: { status: "approved" }, orderBy: { createdAt: "asc" } })).map((c) => ({ id: c.id, productId: c.productId, stepId: c.stepId, size: c.size, grade: c.grade, from: c.from, rateE4: c.rateE4, slabs: c.slabs as any, slabBasis: c.slabBasis as any, repairRateE4: c.repairRateE4 }));
}
/** নতুন রেট বসলে "রেট বসেনি" তালিকা আবার দেখা হয় */
export async function recheckMissingRates(x: Pick<Ctx, "db">) {
  const rows = await x.db.workEntry.findMany({ where: { rateMissing: true } });
  if (!rows.length) return 0;
  const cards = await rateCards(x.db);
  const grades = new Map((await x.db.worker.findMany({ select: { id: true, grade: true } })).map((w) => [w.id, w.grade]));
  const ok = rows.filter((r) => pickRate(cards, { productId: r.productId, stepId: r.stepId, size: r.size, grade: r.workerId ? (grades.get(r.workerId) ?? null) : null, date: r.date }));
  await x.db.workEntry.updateMany({ where: { id: { in: ok.map((r) => r.id) } }, data: { rateMissing: false } });
  return ok.length;
}
const LIVE = { notIn: ["review", "returned", "corrected"] };
/** এক লটে এক ধাপের ভালো পিস ও ব্যবহৃত পিস */
export async function stepTotals(tx: Tx, lotId: string, stepId: string) {
  const g = await tx.workEntry.groupBy({ by: ["kind"], where: { lotId, stepId, status: LIVE }, _sum: { goodM: true, rejectM: true, repairM: true } }) as any[];
  const of = (k: string[]) => g.filter((r) => k.includes(r.kind)).reduce((a, r) => ({ good: a.good + Number(r._sum.goodM ?? 0), reject: a.reject + Number(r._sum.rejectM ?? 0), repair: a.repair + Number(r._sum.repairM ?? 0) }), { good: 0, reject: 0, repair: 0 });
  const all = of(["work", "correction", "repair"]), main = of(["work", "correction"]);
  const sub = await tx.subJob.aggregate({ where: { lotId, stepId, direction: "out" }, _sum: { goodM: true, rejectM: true, lostM: true } });
  // বাইরে পাঠানো, এখনো না ফেরা পিসও ব্যবহৃত; নইলে একই পিস ভেতরেও লেখা যেত
  const away = Number((await tx.subJob.aggregate({ where: { lotId, stepId, direction: "out" }, _sum: { qtyM: true } }))._sum.qtyM ?? 0);
  const s = { good: Number(sub._sum.goodM ?? 0), bad: Number(sub._sum.rejectM ?? 0) + Number(sub._sum.lostM ?? 0) };
  return { good: all.good + s.good, used: main.good + main.reject + main.repair + away, reject: all.reject + s.bad, waitingRepair: main.repair - of(["repair"]).good - of(["repair"]).reject };
}
export async function previousStep(tx: Tx, productId: string, stepId: string): Promise<string | null> {
  const steps = await tx.productStep.findMany({ where: { productId }, orderBy: { seq: "asc" } });
  const i = steps.findIndex((s) => s.stepId === stepId);
  return i > 0 ? steps[i - 1]!.stepId : null;
}
const n = (m: number) => m / 1000;

/** online হলে নিয়ম ভাঙলে আটকায়; offline থেকে এলে কিছুই হারায় না, যাচাইয়ের তালিকায় যায় */
export async function saveWork(x: Ctx, b: WorkIn, meta: { offline: boolean; receivedAt?: Date; clockSkew?: boolean }) {
  const old = await x.db.workEntry.findUnique({ where: { id: b.id } });
  if (old) return { id: old.id, status: old.status, again: true };
  const scope = x.scope("work.write");
  if (!scope) x.need("work.write");
  if (!!b.workerId === !!b.teamId) throw bad("একজন শ্রমিক বা একটি দল বাছুন।", "Pick one worker or one team.");
  if (b.goodM + b.rejectM + b.repairM <= 0) throw bad("কত পিস হয়েছে লিখুন।", "Enter the number of pieces.");
  if (b.date > addDays(x.today, 0)) throw bad("সামনের তারিখে কাজ লেখা যায় না।", "Work cannot be entered for a future date.");
  const [worker, team, product, inSteps, set] = await Promise.all([
    b.workerId ? x.db.worker.findUnique({ where: { id: b.workerId } }) : null, b.teamId ? x.db.team.findUnique({ where: { id: b.teamId } }) : null,
    x.db.product.findUnique({ where: { id: b.productId } }), x.db.productStep.findFirst({ where: { productId: b.productId, stepId: b.stepId } }), settingsOf(x.db, x.me.factoryId),
  ]);
  if ((b.workerId && !worker) || (b.teamId && !team) || !product) throw notFound();
  if (!inSteps) throw bad("এই পণ্যে এই ধাপ নেই।", "This product does not have this step.");
  const teamId = b.teamId ?? worker?.teamId;
  if (scope === "team" && (!teamId || !x.me.teamIds.includes(teamId))) throw new Fail(403, "NOT_YOUR_TEAM", "এই শ্রমিক আপনার দলের নয়।", "This worker is not in your team.");
  if (worker && (worker.joinDate > b.date || (worker.leaveDate && worker.leaveDate < b.date))) throw bad(`এই তারিখে ${worker.name} কাজে ছিলেন না। তারিখ দেখুন।`, "This worker was not employed on that date.");
  await openPeriod(x, b.date).catch((e) => { if (!meta.offline) throw e; });

  let bundle = b.bundleId ? await x.db.bundle.findUnique({ where: { id: b.bundleId } }) : null;
  if (!bundle && b.bundleCode) { bundle = await x.db.bundle.findFirst({ where: { code: b.bundleCode.trim().toUpperCase() } }); if (!bundle) throw notFound("এই কোডের বান্ডিল নেই। কোডটি আবার দেখুন।", "No bundle has this code."); }
  const lotId = b.lotId ?? bundle?.lotId ?? null;
  const lot = lotId ? await x.db.lot.findUnique({ where: { id: lotId } }) : null;
  if (lotId && (!lot || lot.productId !== b.productId)) throw bad("লটের পণ্য আর কাজের পণ্য এক নয়।", "The lot is for another product.");
  if (lot?.status === "paused" && !meta.offline) throw conflict("এই লট থামানো আছে। আগে চালু করুন।", "This lot is paused.");

  const review: string[] = [], flags: string[] = [];
  const stop = (code: string, bn: string, en: string) => { if (!meta.offline) throw conflict(bn, en, code); review.push(code); };
  if (lotId) await x.db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lotId}, 0)) IS NULL AS ok`;
  if (bundle && b.kind === "work") {
    const dup = await x.db.workEntry.findFirst({ where: { bundleId: bundle.id, stepId: b.stepId, kind: "work", status: LIVE } });
    if (dup) stop("BUNDLE_TWICE", "এই বান্ডিলের এই ধাপ আগেই লেখা হয়েছে।", "This bundle and step is already entered.");
  }
  if (lotId && lot) {
    const t = await stepTotals(x.db, lotId, b.stepId);
    if (b.kind === "repair") { if (b.goodM + b.rejectM > t.waitingRepair) stop("OVER_REPAIR", `মেরামতের জন্য আছে ${n(t.waitingRepair)}টি। এর বেশি লেখা যাবে না।`, `Only ${n(t.waitingRepair)} are waiting for repair.`); }
    else {
      const prev = await previousStep(x.db, b.productId, b.stepId);
      if (prev) {
        const room = (await stepTotals(x.db, lotId, prev)).good - t.used;
        if (b.goodM + b.rejectM + b.repairM > room) stop("OVER_PREVIOUS", `আগের ধাপে ভালো পিস বাকি ${n(Math.max(0, room))}টি। এর বেশি লেখা যাবে না।`, `The previous step has only ${n(Math.max(0, room))} good pieces left.`);
      } else if (t.used + b.goodM + b.rejectM + b.repairM > Number(lot.qtyM)) flags.push("over_lot");
    }
  }
  if (worker) {
    const a = await x.db.attendance.findFirst({ where: { workerId: worker.id, date: b.date } });
    if (a && ["absent", "leave"].includes(a.status)) flags.push("absent");
    else if (!a && set.wage.weekly.includes(weekday(b.date))) flags.push("off_day");
    const hist = await x.db.$queryRaw<{ avg: number | null; days: bigint; today: bigint | null }[]>`
      SELECT avg(q) FILTER (WHERE d < ${b.date}) AS avg, count(*) FILTER (WHERE d < ${b.date}) AS days, max(q) FILTER (WHERE d = ${b.date}) AS today FROM (
        SELECT "date" d, sum("goodM") q FROM "WorkEntry" WHERE "factoryId" = current_factory() AND "workerId" = ${worker.id}::uuid AND "stepId" = ${b.stepId}::uuid AND "productId" = ${b.productId}::uuid
          AND "date" BETWEEN ${addDays(b.date, -14)} AND ${b.date} AND "status" NOT IN ('review', 'returned', 'corrected') GROUP BY 1) t`;
    const h = hist[0]!;
    if (Number(h.days) >= 3 && (Number(h.today ?? 0) + b.goodM) * 100 > Number(h.avg) * set.wage.spikePct) flags.push("spike");
  }
  if (meta.clockSkew) flags.push("clock");
  if (!meta.offline && !b.confirm && flags.some((f) => f !== "off_day")) {
    const text: Record<string, [string, string]> = { absent: ["এই দিনে শ্রমিক অনুপস্থিত লেখা আছে।", "The worker is marked absent that day."], spike: ["গত ১৪ দিনের গড়ের চেয়ে অনেক বেশি।", "Much more than the 14-day average."], over_lot: ["লটের মোট পিসের চেয়ে বেশি হচ্ছে।", "More than the lot's quantity."], clock: ["ফোনের ঘড়ি ঠিক নেই।", "The phone's clock is wrong."] };
    const f = flags.find((k) => text[k])!;
    throw new Fail(409, "CONFIRM", text[f]![0], text[f]![1], { confirm: flags });
  }
  const cards = await rateCards(x.db);
  const rateMissing = !lot?.contractAmount && !pickRate(cards, { productId: b.productId, stepId: b.stepId, size: b.size ?? bundle?.size ?? null, grade: worker?.grade ?? null, date: b.date }) && !(worker && ["daily", "hourly", "monthly"].includes(worker.wageType));
  const odd = flags.some((f) => f !== "off_day");
  const self = x.can("work.review");
  const status = review.length ? "review" : self && b.source !== "worker" ? "approved" : b.source === "worker" || b.source === "qr" || odd || set.wage.managerApproval ? "submitted" : "approved";
  const members = team ? await teamMembers(x.db, team, b.date) : undefined;
  if (team && !members?.length) throw bad("এই দলে কোনো শ্রমিক নেই। আগে দলে শ্রমিক দিন।", "This team has no workers.");
  const e = await x.db.workEntry.create({ data: {
    id: b.id, date: b.date, workerId: b.workerId ?? null, teamId: b.teamId ?? null, members, productId: b.productId, stepId: b.stepId, size: b.size ?? bundle?.size ?? null, lotId, bundleId: bundle?.id ?? null, goodM: b.goodM, rejectM: b.rejectM, repairM: b.repairM, rejectReason: b.rejectM ? (b.rejectReason ?? "worker") : null, kind: b.kind,
    status, rateMissing, flags, source: b.source, by: x.me.memberId, byName: x.me.name, deviceId: x.me.deviceId, deviceAt: b.deviceAt ? new Date(b.deviceAt) : null, receivedAt: meta.receivedAt ?? new Date(), approvedBy: status === "approved" ? x.me.memberId : null, approvedAt: status === "approved" ? new Date() : null, reviewReason: review[0] ?? null, note: b.note ?? null, minutes: b.minutes ?? null,
  } as any });
  if (lot && lot.status === "created") await x.db.lot.update({ where: { id: lot.id }, data: { status: "running", startDate: lot.startDate ?? b.date, statusAt: new Date() } });
  await x.audit("create", "WorkEntry", e.id, null, { date: b.date, workerId: b.workerId, teamId: b.teamId, goodM: b.goodM, rejectM: b.rejectM, status, flags }, self && x.me.role !== "supervisor");
  if (review.length) { await x.db.reviewItem.create({ data: { kind: review[0]!, refType: "WorkEntry", refId: e.id, data: { by: x.me.name, date: b.date, goodM: b.goodM } } as any }); await notify(x, ["owner", "manager"], "review", "যাচাই দরকার", `${worker?.name ?? team?.name}: ${n(b.goodM)} ${product.unit}`, "/work?tab=review"); }
  return { id: e.id, status, rateMissing, flags, review: review[0] ?? null };
}
/** ভাগের নিয়ম কাজের দিনই লেখা থাকে, যাতে পরে দল বদলালেও পুরোনো ভাগ না বদলায় */
export async function teamMembers(tx: Tx, team: { id: string; split: string; shares: unknown }, date: string) {
  const ws = await tx.worker.findMany({ where: { teamId: team.id, joinDate: { lte: date }, OR: [{ leaveDate: null }, { leaveDate: { gte: date } }] }, orderBy: { code: "asc" }, select: { id: true, code: true } });
  const shares = team.shares as Record<string, number>;
  return ws.map((w) => ({ workerId: w.id, code: w.code, weight: team.split === "fixed" ? Math.round((shares[w.id] ?? 0) * 100) : team.split === "attendance" ? null : 1 })).filter((m) => m.weight !== 0);
}
