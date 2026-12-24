import { z } from "zod";
import { addDays, canMove } from "@k/core";
import { api, bad, conflict, Fail, loadMe, makeCtx, notFound, onError, parse, readJson, route, zDate, zId, zQty, type Ctx } from "../lib/http.ts";
import { db } from "../lib/db.ts";
import { rateCards, saveWork, stepTotals, zWork } from "../lib/work.ts";
import { applyAttendance, zAttendance } from "../lib/attendance.ts";
import { hash } from "../lib/crypto.ts";
import { notify } from "../lib/notify.ts";
import { settingsOf } from "../lib/setup.ts";

const teamFilter = async (x: Ctx) => {
  if (x.scope("work.read") !== "team") return {};
  const ids = (await x.db.worker.findMany({ where: { teamId: { in: x.me.teamIds } }, select: { id: true } })).map((w) => w.id);
  return { OR: [{ workerId: { in: ids } }, { teamId: { in: x.me.teamIds } }] };
};
route("post", "/api/work", { perm: "work.write", body: zWork }, (x) => saveWork(x, x.body, { offline: false }));
/** ডেস্কটপের ছক: ঠিক লাইনগুলো সেভ হয়, ভুলগুলো কারণসহ ফেরত */
route("post", "/api/work/grid", { perm: "work.write", body: z.object({ rows: z.array(zWork).max(500) }), timeout: 60_000 }, async (x) => {
  const out: any[] = [];
  for (const [i, r] of x.body.rows.entries()) {
    try { await x.db.$executeRawUnsafe("SAVEPOINT line"); out.push({ i, ...(await saveWork(x, { ...r, source: "grid" }, { offline: false })) }); await x.db.$executeRawUnsafe("RELEASE SAVEPOINT line"); }
    catch (e) { if (!(e instanceof Fail)) throw e; await x.db.$executeRawUnsafe("ROLLBACK TO SAVEPOINT line"); out.push({ i, id: r.id, error: { code: e.code, message: e.bn, message_en: e.en, data: e.data } }); }
  }
  return { rows: out };
});
route("get", "/api/work", { perm: "work.read", q: z.object({ from: zDate, to: zDate, workerId: zId.optional(), status: z.string().optional(), missing: z.string().optional(), lotId: zId.optional() }) }, async (x) => {
  const status = x.q.status?.split(",");
  const rows = await x.db.workEntry.findMany({ where: { AND: [await teamFilter(x), { ...(x.q.missing || status ? {} : { date: { gte: x.q.from, lte: x.q.to } }), ...(x.q.workerId ? { workerId: x.q.workerId } : {}), ...(status ? { status: { in: status } } : {}), ...(x.q.missing ? { rateMissing: true, status: { not: "corrected" } } : {}), ...(x.q.lotId ? { lotId: x.q.lotId } : {}) }] }, orderBy: { receivedAt: "desc" }, take: 1000 });
  return rows.map(({ rateMissing, members, ...r }) => ({ ...r, ...(x.can("rate.read") ? { rateMissing } : {}), team: members ? (members as any[]).length : undefined }));
});
async function move(x: Ctx, id: string, to: string, data: object = {}) {
  const e = await x.db.workEntry.findFirst({ where: { AND: [{ id }, await teamFilter(x)] } });
  if (!e) throw notFound();
  if (!canMove("work", e.status, to)) throw conflict("এই কাজের অবস্থা এখন বদলানো যায় না। পেজ নতুন করে দেখুন।", "This entry cannot change to that state.", "BAD_STATE");
  if (x.scope("work.approve") === "team" && (e.flags as string[]).some((f) => f !== "off_day")) throw new Fail(403, "MANAGER_ONLY", "অস্বাভাবিক কাজ ম্যানেজার বা মালিক অনুমোদন করবেন।", "Unusual entries need a manager.");
  await x.db.workEntry.update({ where: { id }, data: { status: to, ...data } });
  await x.audit(to, "WorkEntry", id, { status: e.status }, { status: to }, e.by === x.me.memberId);
  return e;
}
route("post", "/api/work/approve", { perm: "work.approve", body: z.object({ ids: z.array(zId).min(1).max(500) }) }, async (x) => {
  for (const id of x.body.ids) {
    const e = await x.db.workEntry.findUnique({ where: { id } });
    if (e?.status === "review") throw conflict("এটি যাচাইয়ের তালিকায়। সেখান থেকে সিদ্ধান্ত দিন।", "Decide this one in the review list.");
    await move(x, id, "approved", { approvedBy: x.me.memberId, approvedAt: new Date() });
  }
  return { count: x.body.ids.length };
});
route("post", "/api/work/:id/return", { perm: "work.approve", body: z.object({ reason: z.string().trim().min(2, "কারণ লিখুন।").max(300) }) }, async (x) => { await move(x, x.p.id!, "returned", { reviewReason: x.body.reason }); });
/** সংশোধন: মূল এন্ট্রি যেমন ছিল থাকে, পার্থক্যটুকু নতুন এন্ট্রি হয় */
route("post", "/api/work/:id/correct", { perm: "work.review", body: z.object({ id: zId, goodM: zQty, rejectM: zQty.default(0), repairM: zQty.default(0), reason: z.string().trim().min(2, "কেন সংশোধন করছেন লিখুন।").max(300) }) }, async (x) => correctWork(x, x.p.id!, x.body));
export async function correctWork(x: Ctx, id: string, b: { id: string; goodM: number; rejectM: number; repairM: number; reason: string }) {
  await x.db.$queryRaw`SELECT 1 FROM "WorkEntry" WHERE "id" = ${id}::uuid AND "factoryId" = current_factory() FOR UPDATE`;
  const e = await x.db.workEntry.findUnique({ where: { id } });
  if (!e || e.kind === "correction") throw notFound();
  if (!["approved", "in_wage", "locked", "submitted"].includes(e.status)) throw conflict("এই এন্ট্রি সংশোধন করা যায় না।", "This entry cannot be corrected.");
  if (await x.db.workEntry.count({ where: { id: b.id } })) return { id: b.id, again: true };
  const done = await x.db.workEntry.aggregate({ where: { correctsId: id }, _sum: { goodM: true, rejectM: true, repairM: true } });
  const d = (k: "goodM" | "rejectM" | "repairM") => b[k] - Number(e[k]) - Number(done._sum[k] ?? 0);
  const delta = { goodM: d("goodM"), rejectM: d("rejectM"), repairM: d("repairM") };
  if (!delta.goodM && !delta.rejectM && !delta.repairM) throw bad("সংখ্যা বদলায়নি।", "Nothing changed.");
  if (e.lotId && delta.goodM < 0) {
    const steps = await x.db.productStep.findMany({ where: { productId: e.productId }, orderBy: { seq: "asc" } });
    const next = steps[steps.findIndex((s) => s.stepId === e.stepId) + 1];
    if (next && (await stepTotals(x.db, e.lotId, e.stepId)).good + delta.goodM < (await stepTotals(x.db, e.lotId, next.stepId)).used) throw conflict("পরের ধাপে এর চেয়ে বেশি পিস লেখা আছে। আগে সেটি ঠিক করুন।", "The next step already used more pieces. Fix that first.");
  }
  const c = await x.db.workEntry.create({ data: { id: b.id, date: e.date, workerId: e.workerId, teamId: e.teamId, members: e.members ?? undefined, productId: e.productId, stepId: e.stepId, size: e.size, lotId: e.lotId, bundleId: e.bundleId, ...delta, rejectReason: e.rejectReason, kind: "correction", correctsId: id, status: e.status === "submitted" ? "submitted" : "approved", rateMissing: e.rateMissing, source: "grid", by: x.me.memberId, byName: x.me.name, approvedBy: x.me.memberId, approvedAt: new Date(), note: b.reason } as any });
  await x.audit("correct", "WorkEntry", id, { goodM: e.goodM, rejectM: e.rejectM, repairM: e.repairM }, b);
  await notify(x, ["owner"], "correction", "কাজ সংশোধন হয়েছে", `${x.me.name}: ${Number(delta.goodM) / 1000} পিস`, "/work");
  return { id: c.id, delta };
}

/** ---------- যাচাইয়ের তালিকা ---------- */
route("get", "/api/review", { perm: "work.review" }, async (x) => {
  const items = await x.db.reviewItem.findMany({ where: { status: "open" }, orderBy: { createdAt: "desc" }, take: 500 });
  const work = new Map((await x.db.workEntry.findMany({ where: { id: { in: items.filter((i) => i.refType === "WorkEntry").map((i) => i.refId!) } } })).map((w) => [w.id, w]));
  return items.map((i) => ({ ...i, work: i.refId ? work.get(i.refId) : undefined }));
});
route("post", "/api/review/:id", { perm: "work.review", body: z.object({ decision: z.enum(["accept", "reject"]), choice: z.any().optional(), goodM: zQty.optional() }) }, async (x) => {
  const i = await x.db.reviewItem.findUnique({ where: { id: x.p.id! } });
  if (!i || i.status !== "open") throw notFound();
  const done = { status: "done", decision: x.body.decision, decidedBy: x.me.memberId, decidedAt: new Date() };
  if (i.refType === "WorkEntry") {
    const e = await x.db.workEntry.findUniqueOrThrow({ where: { id: i.refId! } });
    if (x.body.decision === "reject") await move(x, e.id, "returned", { reviewReason: i.kind });
    else if (i.kind === "BUNDLE_TWICE") throw conflict("একই বান্ডিল ও ধাপের মজুরি দুবার হয় না। আগেরটি ভুল হলে সেটি সংশোধন করুন, তারপর এটি বাদ দিয়ে নতুন করে লিখুন।", "A bundle and step is paid once. Correct the earlier entry instead.");
    else {
      if (e.lotId) {
        const prevRoom = await room(x, e);
        if (prevRoom !== null && Number(e.goodM) + Number(e.rejectM) + Number(e.repairM) > prevRoom) throw conflict(`আগের ধাপে এখনো ভালো পিস বাকি ${prevRoom / 1000}টি। আগে সেই ধাপের কাজ লিখুন, অথবা এটি বাদ দিন।`, `Only ${prevRoom / 1000} good pieces are left from the previous step.`);
      }
      await move(x, e.id, "approved", { approvedBy: x.me.memberId, approvedAt: new Date() });
    }
  } else if (i.kind === "ATTENDANCE") {
    const d = i.data as any, pick = x.body.decision === "accept" ? d.incoming : d.current;
    await x.db.attendance.updateMany({ where: { workerId: d.workerId, date: d.date }, data: { status: pick.status, lateMin: pick.lateMin ?? 0, otMin: pick.otMin ?? 0, conflict: false, by: x.me.memberId } });
    await x.audit("resolve", "Attendance", d.workerId, d.current, pick);
  }
  await x.db.reviewItem.update({ where: { id: i.id }, data: done });
});
async function room(x: Ctx, e: any): Promise<number | null> {
  const { previousStep } = await import("../lib/work.ts");
  const prev = await previousStep(x.db, e.productId, e.stepId);
  return prev ? (await stepTotals(x.db, e.lotId, prev)).good - (await stepTotals(x.db, e.lotId, e.stepId)).used : null;
}

/** ---------- Offline sync ----------
 * প্যাকেজ ও মেয়াদের নিয়ম আলাদা: মেয়াদ শেষের আগে করা এন্ট্রি পরে এলেও নেওয়া হয়; "মোবাইল" বাদ গেলে ফোনের অপাঠানো সব নেওয়ার পর ফোন স্থগিত হয়।
 */
const zItem = z.object({ id: zId, kind: z.enum(["work", "attendance"]), data: z.record(z.string(), z.any()), deviceAt: z.string().max(40) });
api.post("/api/sync", async (c) => {
  const { me, sub } = await loadMe(c, true);
  const device = me.deviceId ? await db.platform.device.findUnique({ where: { id: me.deviceId } }) : null;
  const allowed = sub.package === "both" || (sub.package === "mobile") === (me.client === "app");
  if (!allowed && device?.status !== "draining") throw new Fail(403, me.client === "app" ? "PACKAGE_NO_APP" : "PACKAGE_NO_WEB", me.client === "app" ? "আপনার প্যাকেজে মোবাইল অ্যাপ নেই।" : "আপনার প্যাকেজে ওয়েব নেই।", "Not in your package.");
  const b = parse(z.object({ now: z.string().max(40), pending: z.number().int().min(0).default(0), items: z.array(zItem).max(200) }), await readJson(c));
  const skewMs = Date.now() - Date.parse(b.now), clockSkew = !(Math.abs(skewMs) <= 600_000);
  const results: any[] = [];
  for (const it of b.items) {
    try {
      results.push(await db.tenant(me.factoryId, async (tx) => {
        const x = makeCtx(tx, me, c, sub.features);
        const seen = await tx.syncResult.findFirst({ where: { clientId: it.id } });
        if (seen) return seen.result;
        const at = new Date(Date.parse(it.deviceAt) + (clockSkew ? skewMs : 0));
        if (Number.isNaN(at.getTime())) throw bad("ফোনের সময় পড়া যায়নি।", "The phone time is not readable.");
        if (sub.state === "readonly" && at.getTime() > sub.endsAt.getTime() + 7 * 86_400_000) throw new Fail(402, "PACKAGE_ENDED", "প্যাকেজের মেয়াদ শেষ হওয়ার পর লেখা এন্ট্রি।", "Entered after the package ended.");
        const r = it.kind === "work" ? await saveWork(x, parse(zWork, { ...it.data, id: it.id, deviceAt: at.toISOString() }), { offline: true, clockSkew })
          : await applyAttendance(x, parse(zAttendance, it.data), { offline: true, deviceAt: at, clockSkew });
        const result = { id: it.id, ok: true, status: (r as any).status === "review" || (r as any).conflict ? "review" : "sent", detail: r };
        await tx.syncResult.create({ data: { clientId: it.id, kind: it.kind, result: JSON.parse(JSON.stringify(result)) } as any });
        return result;
      }));
    } catch (e) {
      // চুপচাপ কিছু বাদ যায় না: নেওয়া না গেলে সার্ভারের যাচাইয়ের তালিকায়ও লেখা থাকে
      if (!(e instanceof Fail)) { results.push({ id: it.id, ok: false, retry: true }); onError(e, c); continue; }
      const result = { id: it.id, ok: true, status: "review", error: { code: e.code, message: e.bn, message_en: e.en } };
      await db.tenant(me.factoryId, async (tx) => {
        await tx.syncResult.create({ data: { clientId: it.id, kind: it.kind, result } as any });
        await tx.reviewItem.create({ data: { kind: "REFUSED", refType: "Sync", refId: it.id, data: { ...it.data, kind: it.kind, by: me.name, why: e.bn, code: e.code } } as any });
      }).catch(() => undefined);
      results.push(result);
    }
  }
  if (device) {
    const drained = device.status === "draining" && b.pending - b.items.length <= 0;
    await db.platform.device.update({ where: { id: device.id }, data: { lastSyncAt: new Date(), lastSeenAt: new Date(), pendingCount: Math.max(0, b.pending - b.items.length), appVersion: c.req.header("x-app-version")?.slice(0, 20), ...(drained ? { status: "suspended" } : {}) } });
  }
  return c.json(JSON.parse(JSON.stringify({ results, clockSkew, serverTime: new Date() })));
});
/** ফোনে রাখার তালিকা, যাতে নেট ছাড়া কাজ চলে */
route("get", "/api/offline", { perm: ["work.write", "attendance.write"] }, async (x) => {
  const team = x.scope("work.write") === "team";
  const workers = await x.db.worker.findMany({ where: { status: "active", ...(team ? { teamId: { in: x.me.teamIds } } : {}) }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true, teamId: true, shiftId: true, wageType: true } });
  const { wage: set } = await settingsOf(x.db, x.me.factoryId), ids = workers.map((w) => w.id);
  const last = await x.db.$queryRaw<any[]>`SELECT DISTINCT ON ("workerId") "workerId", "productId", "stepId", "size", "lotId" FROM "WorkEntry" WHERE "factoryId" = current_factory() AND "workerId" = ANY(${ids}::uuid[]) AND "date" >= ${addDays(x.today, -30)} AND "kind" = 'work' ORDER BY "workerId", "receivedAt" DESC`;
  const lots = await x.db.lot.findMany({ where: { status: { in: ["created", "running"] } }, select: { id: true, code: true, productId: true, size: true, qtyM: true }, take: 300, orderBy: { createdAt: "desc" } });
  return {
    date: x.today, last, lots,
    // সময় লেখার ঘর শুধু যাদের দরকার: বেতনের শ্রমিক, বা মেশিন-সময় ধরে খরচ ভাগ হলে সবাই
    workers: workers.map(({ wageType, ...w }) => ({ ...w, timed: set.overheadBy === "machine" || wageType !== "piece" })),
    teams: await x.db.team.findMany({ where: { active: true, ...(team ? { id: { in: x.me.teamIds } } : {}) }, select: { id: true, name: true, split: true } }),
    products: (await x.db.product.findMany({ where: { active: true }, orderBy: { sort: "asc" } })).map((p) => ({ id: p.id, name: p.name, unit: p.unit, sizes: p.sizes })),
    productSteps: await x.db.productStep.findMany({ orderBy: { seq: "asc" }, select: { productId: true, stepId: true } }), steps: await x.db.step.findMany({ where: { active: true }, orderBy: { sort: "asc" }, select: { id: true, name: true } }),
    bundles: await x.db.bundle.findMany({ where: { active: true, lotId: { in: lots.map((l) => l.id) } }, select: { id: true, code: true, lotId: true, size: true, qtyM: true }, take: 5000 }),
    shifts: await x.db.shift.findMany({ where: { active: true } }), today: await x.db.attendance.findMany({ where: { date: x.today, workerId: { in: ids } }, select: { workerId: true, status: true, lateMin: true, otMin: true, conflict: true } }),
  };
});
/** ---------- বসে থাকা ---------- */
route("post", "/api/idle", { perm: "work.write", body: z.object({ date: zDate, workerIds: z.array(zId).min(1, "কারা বসে ছিল বাছুন।"), reason: z.enum(["power", "material", "machine", "other"]), minutes: z.number().int().min(1).max(720) }) }, async (x) => {
  const { wage } = await settingsOf(x.db, x.me.factoryId);
  const ok = await x.db.worker.count({ where: { id: { in: x.body.workerIds }, ...(x.scope("work.write") === "team" ? { teamId: { in: x.me.teamIds } } : {}) } });
  if (ok !== x.body.workerIds.length) throw notFound();
  await x.db.idleTime.createMany({ data: x.body.workerIds.map((workerId) => ({ workerId, date: x.body.date, reason: x.body.reason, minutes: x.body.minutes, paid: wage.idlePay, by: x.me.memberId })) as any });
  await x.audit("create", "IdleTime", null, null, x.body);
});
route("get", "/api/idle", { perm: "work.read", q: z.object({ from: zDate, to: zDate }) }, (x) => x.db.idleTime.findMany({ where: { date: { gte: x.q.from, lte: x.q.to } }, orderBy: { date: "desc" } }));
/** কোন কাজে রেট বসেনি, রেট বসানোর পেজের জন্য */
route("get", "/api/rates/missing", { perm: "rate.read" }, async (x) => {
  const g = await x.db.workEntry.groupBy({ by: ["productId", "stepId", "size"], where: { rateMissing: true, status: { notIn: ["returned", "corrected"] } }, _sum: { goodM: true }, _count: true, _min: { date: true } }) as any[];
  return { list: g.map((r) => ({ productId: r.productId, stepId: r.stepId, size: r.size, goodM: Number(r._sum.goodM), count: r._count, from: r._min.date })), cards: (await rateCards(x.db)).length };
});
export const tokenHash = hash;
