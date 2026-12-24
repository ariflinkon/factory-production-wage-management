import { allocate, amountOf, bomNeed, costPerGoodPiece, dayMinutes, daysInMonth, earnFromWork, mulDiv, pickRate, shareLabour, spreadOverhead, type SlipLine } from "@k/core";
import type { Ctx } from "./http.ts";
import { settingsOf } from "./setup.ts";
import { bomFor, linesOf, OUT_KINDS } from "./stock.ts";
import { rateCards } from "./work.ts";

type X = Pick<Ctx, "db" | "me">;
interface Work { id: string; date: string; workerId: string | null; teamId: string | null; members: unknown; productId: string; stepId: string; size: string | null; lotId: string | null; goodM: bigint; rejectM: bigint; minutes: number | null }
interface Day { workerId: string; date: string; workedMin: number }
export const TIME_TYPES = ["daily", "hourly", "monthly"];
type Part = { lotId: string | null; weight: number };
const merge = (l: Part[]): Part[] => [...Map.groupBy(l, (p) => p.lotId)].map(([lotId, a]) => ({ lotId, weight: a.reduce((s, p) => s + p.weight, 0) }));

/** কোন লটে কত আয় ও কত মিনিট, শ্রমিক ধরে। চূড়ান্ত ও আনুমানিক দুই হিসাবই এখান থেকে যায়, তাই নিয়ম একটিই। */
async function weights(x: X, work: Work[], days: Day[], period: { from: string; to: string }) {
  const [cards, { wage }, workers] = [await rateCards(x.db), await settingsOf(x.db, x.me.factoryId, period.to), new Map((await x.db.worker.findMany({ select: { id: true, grade: true, wageType: true } })).map((w) => [w.id, w]))];
  const p = { ...period, weekStart: wage.weekStart }, earn = (rows: Work[], grade: string | null) => earnFromWork(rows.map((r) => ({ id: r.id, date: r.date, productId: r.productId, stepId: r.stepId, size: r.size, qtyM: Number(r.goodM) })), cards, grade, p).groups.reduce((s, g) => s + g.amount, 0);
  const solo = Map.groupBy(work.filter((r) => r.workerId), (r) => r.workerId!), att = Map.groupBy(days, (d) => d.workerId), team = new Map<string, Part[]>();
  for (const g of Map.groupBy(work.filter((r) => r.teamId && r.members), (r) => [r.lotId, r.date, JSON.stringify(r.members)].join("|")).values()) {
    const f = g[0]!, m = f.members as { workerId: string; weight: number | null }[], parts = allocate(earn(g, null), m.map((v) => ({ code: v.workerId, weight: v.weight ?? 1000 })));
    m.forEach((v, i) => (team.get(v.workerId) ?? team.set(v.workerId, []).get(v.workerId)!).push({ lotId: f.lotId, weight: parts[i]! }));
  }
  return { workers, type: (id: string) => workers.get(id)?.wageType ?? "piece",
    pieces: (id: string, rows = solo.get(id) ?? []): Part[] => [...Map.groupBy(rows, (r) => r.lotId)].map(([lotId, g]) => ({ lotId, weight: earn(g, workers.get(id)?.grade ?? null) })),
    team: (id: string) => merge(team.get(id) ?? []), solo: (id: string) => solo.get(id) ?? [], days: (id: string) => att.get(id) ?? [],
    minutes: (id: string, only?: Day[]): Part[] => { const mine = Map.groupBy((solo.get(id) ?? []).filter((r) => r.lotId), (r) => r.date); return merge((only ?? att.get(id) ?? []).flatMap((d) => dayMinutes(d.workedMin, (mine.get(d.date) ?? []).map((r) => ({ lotId: r.lotId!, minutes: r.minutes, pieces: Math.max(0, Number(r.goodM) + Number(r.rejectM)) }))))); } };
}
const PICK = { id: true, date: true, workerId: true, teamId: true, members: true, productId: true, stepId: true, size: true, lotId: true, goodM: true, rejectM: true, minutes: true } as const;
/** মজুরি চূড়ান্ত হওয়ার সময় প্রতি স্লিপের খরচ লটে ভাগ করে লেখা হয়। যোগফল = ledger-এ যাওয়া মজুরি (ভবিষ্য তহবিলে কারখানার অংশসহ)। */
export async function recordLabour(x: X, run: { id: string; from: string; to: string }, slips: { workerId: string; lines: unknown; gross: bigint; cuts: bigint }[]) {
  const work = await x.db.workEntry.findMany({ where: { runId: run.id, status: "in_wage" }, select: PICK }), days = await x.db.attendance.findMany({ where: { runId: run.id, status: { in: ["present", "half"] } }, select: { workerId: true, date: true, workedMin: true } });
  const contract = new Set((await x.db.lot.findMany({ where: { contractAmount: { not: null } }, select: { id: true } })).map((l) => l.id)), w = await weights(x, work.filter((r) => !contract.has(r.lotId ?? "")), days, run), rows: any[] = [];
  for (const s of slips) {
    const lines = s.lines as SlipLine[], id = s.workerId, sum = (f: (l: SlipLine) => boolean) => lines.filter(f).reduce((a, l) => a + l.amount, 0), pf = sum((l) => l.kind === "pf") * 2;
    const late = w.solo(id).filter((r) => r.date < run.from), now = w.solo(id).filter((r) => r.date >= run.from), deals = lines.filter((l) => l.kind === "team" && l.ref);
    const parts = shareLabour({ total: Number(s.gross) - Number(s.cuts) + pf, minutes: w.type(id) === "piece" ? [] : w.minutes(id), direct: [
      { amount: sum((l) => l.kind === "piece"), parts: w.pieces(id, now) }, { amount: sum((l) => l.kind === "late" || l.kind === "correction"), parts: w.pieces(id, late) },
      { amount: sum((l) => l.kind === "team" && !l.ref), parts: w.team(id) }, ...deals.map((l) => ({ amount: l.amount, parts: [{ lotId: l.ref!, weight: 1 }] }))] });
    rows.push(...parts.map((p) => ({ runId: run.id, workerId: id, lotId: p.lotId, date: run.to, amount: p.amount })));
  }
  if (rows.length) await x.db.labourShare.createMany({ data: rows });
}
/** এখনো চূড়ান্ত না হওয়া কাজের আনুমানিক মজুরি, লট ধরে (null = কোনো লটে নয়) */
export async function openLabour(x: X, today: string): Promise<Map<string | null, number>> {
  const draft = (await x.db.wageRun.findMany({ where: { status: { in: ["draft", "checked"] } }, select: { id: true } })).map((r) => r.id), free = { OR: [{ runId: null }, { runId: { in: draft } }] };
  const work = await x.db.workEntry.findMany({ where: { status: { in: ["submitted", "approved", "in_wage"] }, ...free }, select: PICK }), out = new Map<string | null, number>();
  // হিসাবে না ধরা পুরোনো হাজিরা টেনে আনা হয় না: শেষ চূড়ান্ত মেয়াদের পর থেকে, বেশি হলে ৪৫ দিন
  const min = new Date(Date.parse(today) - 45 * 86_400_000).toISOString().slice(0, 10), days = await x.db.attendance.findMany({ where: { ...free, date: { gte: min }, status: { in: ["present", "half", "leave", "holiday"] } } });
  if (!work.length && !days.length) return out;
  const from = [min, ...work.map((r) => r.date)].reduce((a, b) => (a < b ? a : b)), w = await weights(x, work, days, { from, to: today }), pay = Map.groupBy(await x.db.wageStructure.findMany({ orderBy: [{ from: "asc" }, { createdAt: "asc" }] }), (s) => s.workerId);
  const add = (l: { lotId: string | null; amount: number }[]) => l.forEach((p) => out.set(p.lotId, (out.get(p.lotId) ?? 0) + p.amount));
  for (const id of w.workers.keys()) {
    const type = w.type(id), direct = [...(TIME_TYPES.includes(type) ? [] : w.pieces(id)), ...w.team(id)]; let time = 0;
    if (type !== "piece") for (const d of w.days(id) as (Day & { status: string })[]) { const s = pay.get(id)?.filter((v) => v.from <= d.date).at(-1); if (!s) continue; const half = d.status === "half" ? 1 : 2;
      time += type === "daily" ? mulDiv(Number(s.dailyRate ?? 0), half, 2) : type === "hourly" ? mulDiv(Number(s.hourlyRate ?? 0), d.workedMin, 60) : mulDiv(Number(s.basic ?? 0) + Number(s.da) + Number(s.houseRent) + Number(s.medical) + Number(s.transport) + Number(s.food), half, 2 * daysInMonth(d.date)); }
    const amount = direct.reduce((s, p) => s + p.weight, 0);
    if (amount || time) add(shareLabour({ total: amount + time, direct: [{ amount, parts: direct }], minutes: w.minutes(id) }));
  }
  return out;
}

export interface LotCost { material: number; wage: number; wageOpen: number; sub: number; direct: number; overhead: number; total: number; goodM: number; perPiece: number | null; estimated: boolean }
export interface CostBook { lots: Map<string, LotCost>; months: Map<string, { overhead: number; overheadLeft: number; wage: number; wageLeft: number; other: number }>; openLeft: number }
const month = (d: string) => d.slice(0, 7);
/**
 * সব লটের আসল খরচ একবারে: ওভারহেড পুরো মাসের সব লটে ভাগ হয় বলে একটি লট আলাদা হিসাব করা যায় না।
 * মাল = দেওয়া − ফেরত; মজুরি = চূড়ান্ত স্লিপ + চলতি কাজের আনুমান; সাব-কন্ট্রাক্ট = ভালো পিসের বিল; ভাগ শুধু শেষ ধাপের ভালো পিসে।
 */
export async function costBook(x: X, today: string): Promise<CostBook> {
  const { wage: set } = await settingsOf(x.db, x.me.factoryId), db = x.db, now = month(today);
  const lots = await db.lot.findMany({ where: { status: { not: "cancelled" } }, select: { id: true, status: true } });
  const mats = await db.stockMove.groupBy({ by: ["lotId"], where: { lotId: { not: null }, kind: { in: OUT_KINDS }, owned: true }, _sum: { value: true } }) as any[];
  const labour = await db.$queryRaw<{ lotId: string | null; m: string; a: number }[]>`SELECT "lotId", left("date", 7) AS m, sum("amount")::float8 AS a FROM "LabourShare" WHERE "factoryId" = current_factory() GROUP BY 1, 2`;
  const subs = await db.subJob.groupBy({ by: ["lotId"], _sum: { billed: true, goodM: true } }) as any[];
  const good = await db.$queryRaw<{ lotId: string; m: string; good: number }[]>`SELECT v."lotId", v.m, sum(v.good)::float8 AS good FROM (
      SELECT e."lotId", left(e."date", 7) AS m, e."goodM" AS good, e."stepId" FROM "WorkEntry" e WHERE e."factoryId" = current_factory() AND e."lotId" IS NOT NULL AND e."status" NOT IN ('review', 'returned', 'corrected')
      UNION ALL SELECT j."lotId", left(r."date", 7), r."goodM", j."stepId" FROM "SubReturn" r JOIN "SubJob" j ON j."id" = r."jobId" AND j."factoryId" = r."factoryId" WHERE r."factoryId" = current_factory()) v
    JOIN "Lot" l ON l."id" = v."lotId" AND l."factoryId" = current_factory()
    JOIN LATERAL (SELECT s."stepId" FROM "ProductStep" s WHERE s."factoryId" = current_factory() AND s."productId" = l."productId" ORDER BY s."seq" DESC LIMIT 1) z ON z."stepId" = v."stepId" GROUP BY 1, 2`;
  const minutes = set.overheadBy === "machine" ? await db.$queryRaw<{ lotId: string; m: string; w: number }[]>`SELECT "lotId", left("date", 7) AS m, sum("minutes")::float8 AS w FROM "WorkEntry" WHERE "factoryId" = current_factory() AND "lotId" IS NOT NULL AND "minutes" > 0 AND "status" NOT IN ('review', 'returned', 'corrected') GROUP BY 1, 2` : [];
  const spent = await db.expense.findMany({ where: { reversedAt: null }, select: { date: true, amount: true, overhead: true, lotId: true } }), open = await openLabour(x, today);
  const wageM = [...labour.map((r) => ({ ...r, a: Math.round(r.a) })), ...[...open].map(([lotId, a]) => ({ lotId, m: now, a }))], months: CostBook["months"] = new Map(), over = new Map<string, number>(), touched = new Map<string, Set<string>>();
  for (const m of new Set([...spent.map((e) => month(e.date)), ...wageM.map((r) => r.m)])) {
    const overhead = spent.filter((e) => month(e.date) === m && e.overhead && !e.lotId).reduce((s, e) => s + Number(e.amount), 0), pays = wageM.filter((r) => r.m === m), by = (l: { lotId: string | null; w: number }[]) => l.filter((r) => r.lotId && r.w > 0).map((r) => ({ id: r.lotId!, weight: r.w }));
    let ws = set.overheadBy === "machine" ? by(minutes.filter((r) => r.m === m)) : set.overheadBy === "piece" ? by(good.filter((r) => r.m === m).map((r) => ({ lotId: r.lotId, w: r.good }))) : [];
    // মিনিট বা পিস লেখা না থাকলে মজুরির অনুপাতে, যাতে খরচ হারিয়ে না যায়
    if (!ws.length) ws = by([...Map.groupBy(pays, (r) => r.lotId)].map(([lotId, a]) => ({ lotId, w: a.reduce((s, r) => s + r.a, 0) })));
    const parts = spreadOverhead(overhead, ws.map((r) => ({ ...r, weight: Math.round(r.weight) }))); for (const [id, a] of parts) { over.set(id, (over.get(id) ?? 0) + a); (touched.get(id) ?? touched.set(id, new Set()).get(id)!).add(m); }
    months.set(m, { overhead, overheadLeft: overhead - [...parts.values()].reduce((s, a) => s + a, 0), wage: pays.reduce((s, r) => s + r.a, 0), wageLeft: pays.filter((r) => !r.lotId).reduce((s, r) => s + r.a, 0), other: spent.filter((e) => month(e.date) === m && !e.overhead && !e.lotId).reduce((s, e) => s + Number(e.amount), 0) });
  }
  const out = new Map<string, LotCost>(), pickSum = (l: any[], id: string, k: string) => Number(l.find((r) => r.lotId === id)?._sum[k] ?? 0);
  for (const l of lots) {
    const material = -pickSum(mats, l.id, "value"), wageOpen = open.get(l.id) ?? 0, wage = wageM.filter((r) => r.lotId === l.id).reduce((s, r) => s + r.a, 0), sub = pickSum(subs, l.id, "billed"), direct = spent.filter((e) => e.lotId === l.id).reduce((s, e) => s + Number(e.amount), 0), overhead = over.get(l.id) ?? 0;
    const total = material + wage + sub + direct + overhead, goodM = Math.round(good.filter((r) => r.lotId === l.id).reduce((s, r) => s + r.good, 0));
    out.set(l.id, { material, wage, wageOpen, sub, direct, overhead, total, goodM, perPiece: goodM > 0 ? mulDiv(total, 1000, goodM) : null, estimated: l.status !== "done" || wageOpen !== 0 || !!touched.get(l.id)?.has(now) });
  }
  return { lots: out, months, openLeft: open.get(null) ?? 0 };
}
export { costPerGoodPiece };

/** মালের এখনকার গড় দাম: ১ এককের দাম E4-এ। স্টক শেষ হলে শেষ কেনার দাম। */
export async function materialPrices(x: X): Promise<Map<string, number>> {
  const out = new Map<string, number>(), rate = (value: number, qtyM: number) => mulDiv(value, 100_000, qtyM);
  for (const g of await x.db.stockMove.groupBy({ by: ["materialId"], where: { owned: true }, _sum: { qtyM: true, value: true } }) as any[]) if (Number(g._sum.qtyM) > 0 && Number(g._sum.value) > 0) out.set(g.materialId, rate(Number(g._sum.value), Number(g._sum.qtyM)));
  for (const m of await x.db.stockMove.findMany({ where: { kind: { in: ["purchase", "opening"] }, value: { gt: 0 }, owned: true }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], distinct: ["materialId"] })) if (!out.has(m.materialId)) out.set(m.materialId, rate(Number(m.value), Number(m.qtyM)));
  return out;
}
export interface Plan { material: number; wage: number; sub: number; overhead: number; total: number; materials: { name: string; unit: string; qtyM: number; rateE4: number | null; amount: number }[]; steps: { name: string; rateE4: number | null; amount: number; outside: boolean }[]; missing: string[]; overheadBp: number }
/** ওভারহেডের হার: গত তিন পুরো মাসে লটের মজুরির শতকরা কত (না থাকলে চলতি মাস) */
export function overheadRate(book: CostBook, today: string): number {
  const all = [...book.months].filter(([m]) => m < month(today)).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, 3).map(([, v]) => v), use = all.some((v) => v.wage > v.wageLeft) ? all : [...book.months.values()], wage = use.reduce((s, v) => s + v.wage - v.wageLeft, 0);
  return wage > 0 ? mulDiv(use.reduce((s, v) => s + v.overhead, 0), 10_000, wage) : 0;
}
/** পরিকল্পিত খরচ: রেসিপি × এখনকার গড় দাম, রেট কার্ড ও বাইরের শেষ রেট। দাম বা রেট না থাকলে ৳০ ধরে চুপ থাকে না, নাম বলে। */
export async function planCost(x: X, o: { productId: string; size?: string | null; qtyM: number; bomVersionId?: string | null; date: string }, book: CostBook, ready?: { prices: Map<string, number>; cards: Awaited<ReturnType<typeof rateCards>> }): Promise<Plan> {
  const bom = o.bomVersionId === undefined ? await bomFor(x.db, o.productId, o.size) : o.bomVersionId ? await x.db.bomVersion.findUnique({ where: { id: o.bomVersionId } }) : null, prices = ready?.prices ?? (await materialPrices(x)), cards = ready?.cards ?? (await rateCards(x.db)), missing: string[] = [];
  const names = new Map((await x.db.material.findMany({ where: { id: { in: linesOf(bom).map((l) => l.materialId) } } })).map((m) => [m.id, m]));
  const materials = linesOf(bom).map((l) => { const m = names.get(l.materialId)!, qtyM = bomNeed(l, o.qtyM, bom!.wasteBp), rateE4 = prices.get(l.materialId) ?? null; if (rateE4 === null) missing.push(m.name); return { name: m.name, unit: m.unit, qtyM, rateE4, amount: rateE4 === null ? 0 : amountOf(qtyM, rateE4) }; });
  if (!bom) missing.push("bom");
  const list = await x.db.productStep.findMany({ where: { productId: o.productId }, orderBy: { seq: "asc" } }), sn = new Map((await x.db.step.findMany({ where: { id: { in: list.map((s) => s.stepId) } } })).map((s) => [s.id, s.name])), jobs = await x.db.subJob.findMany({ where: { stepId: { in: list.map((s) => s.stepId) } }, orderBy: { createdAt: "desc" }, take: 200 });
  const same = new Set((await x.db.lot.findMany({ where: { productId: o.productId, id: { in: jobs.map((j) => j.lotId) } }, select: { id: true } })).map((l) => l.id));
  const steps = list.map((s) => { const c = pickRate(cards, { productId: o.productId, stepId: s.stepId, size: o.size ?? null, grade: null, date: o.date }), j = c ? null : jobs.find((v) => v.stepId === s.stepId && same.has(v.lotId)), rateE4 = c?.rateE4 ?? j?.rateE4 ?? null; if (rateE4 === null) missing.push(sn.get(s.stepId)!); return { name: sn.get(s.stepId)!, rateE4, amount: rateE4 === null ? 0 : amountOf(o.qtyM, rateE4), outside: !!j }; });
  const sum = (l: { amount: number }[]) => l.reduce((s, v) => s + v.amount, 0), material = sum(materials), wage = sum(steps.filter((s) => !s.outside)), sub = sum(steps.filter((s) => s.outside)), overheadBp = overheadRate(book, o.date), overhead = mulDiv(wage, overheadBp, 10_000);
  return { material, wage, sub, overhead, total: material + wage + sub + overhead, materials, steps, missing, overheadBp };
}
