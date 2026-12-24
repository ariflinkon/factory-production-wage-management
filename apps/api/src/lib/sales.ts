import { allocate, formatQty, mulDiv } from "@k/core";
import { bad, conflict, notFound, type Ctx } from "./http.ts";
import type { CostBook } from "./cost.ts";
export interface SaleLine { productId: string; name: string; unit: string; size: string | null; color: string | null; qtyM: number; price: number }
type Same = { productId: string; size?: string | null; color?: string | null };
export const sameKey = (l: Same) => [l.productId, l.size ?? "", l.color ?? ""].join("|");
export const lineSum = (l: { qtyM: number; price: number }) => mulDiv(l.qtyM, l.price, 1000);
const lock = (x: Pick<Ctx, "db">, id: string) => x.db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 3)) IS NULL AS ok`;

/** তৈরি মাল: লট ধরে কত আছে, আগেরটি আগে */
export async function finished(x: Pick<Ctx, "db">) {
  const g = await x.db.$queryRaw<{ productId: string; size: string | null; color: string | null; lotId: string | null; q: number; first: Date }[]>`SELECT "productId", "size", "color", "lotId", sum("qtyM")::float8 AS q, min("createdAt") AS first FROM "FinishedMove" WHERE "factoryId" = current_factory() GROUP BY 1, 2, 3, 4 ORDER BY first`;
  return g.map((r) => ({ ...r, qtyM: Math.round(r.q) }));
}
/** স্টক থেকে বের করা, আগে আসা লট আগে। স্টকের বেশি দেওয়া যায় না; মালিক জেনেশুনে এগোলে সেটুকু লট ছাড়া থাকে। */
export async function shipOut(x: Ctx, o: { lines: SaleLine[]; date: string; kind: string; refId: string; over?: boolean; note?: string }) {
  for (const id of [...new Set(o.lines.map((l) => l.productId))].sort()) await lock(x, id);
  const have = await finished(x), short: string[] = [], rows: any[] = [];
  for (const [k, g] of Map.groupBy(o.lines, sameKey)) {
    const l = g[0]!; let left = g.reduce((s, v) => s + v.qtyM, 0); const mine = have.filter((h) => sameKey(h) === k), total = mine.reduce((s, h) => s + h.qtyM, 0);
    if (left > total) short.push(`${l.name}${l.size ? ` ${l.size}` : ""}${l.color ? ` ${l.color}` : ""}: আছে ${formatQty(Math.max(0, total))} ${l.unit}`);
    const put = (lotId: string | null, q: number) => { if (q) rows.push({ productId: l.productId, size: l.size, color: l.color, lotId, date: o.date, qtyM: -q, kind: o.kind, refId: o.refId, note: o.note, by: x.me.memberId }); };
    for (const h of mine) { if (left <= 0) break; const q = Math.min(left, Math.max(0, h.qtyM)); put(h.lotId, q); left -= q; }
    put(null, left);
  }
  if (short.length && !o.over) {
    const bn = `তৈরি মালের স্টকে এত নেই। ${short.join("; ")}।`;
    if (x.me.role === "owner") throw conflict(bn + " স্টকের হিসাব পিছিয়ে থাকলে মালিক হিসেবে এগোতে পারেন।", "Not enough finished stock.", "CONFIRM", { confirm: ["over_stock"] });
    throw bad(bn + " আগে লট থেকে তৈরি মাল স্টকে তুলুন।", "Not enough finished stock.", "OVER_STOCK");
  }
  if (rows.length) await x.db.finishedMove.createMany({ data: rows });
}
/** অর্ডারে কত চাই, কত গেছে, কত বাকি */
export async function orderLeft(x: Pick<Ctx, "db">, orderId: string) {
  const o = await x.db.order.findUnique({ where: { id: orderId } }); if (!o) throw notFound();
  const lines = await x.db.orderLine.findMany({ where: { orderId }, orderBy: { createdAt: "asc" } }), sent = new Map<string, number>(), stock = await finished(x), products = new Map((await x.db.product.findMany({ where: { id: { in: lines.map((l) => l.productId) } } })).map((p) => [p.id, p]));
  for (const d of await x.db.delivery.findMany({ where: { orderId, status: { not: "cancelled" } } })) for (const l of d.lines as unknown as SaleLine[]) sent.set(sameKey(l), (sent.get(sameKey(l)) ?? 0) + l.qtyM);
  const rows = [...Map.groupBy(lines, sameKey)].map(([k, g]) => { const l = g[0]!, qtyM = g.reduce((s, v) => s + Number(v.qtyM), 0), p = products.get(l.productId); return { productId: l.productId, name: p?.name ?? "", unit: p?.unit ?? "", size: l.size, color: l.color, qtyM, price: Number(l.price), sentM: sent.get(k) ?? 0, leftM: Math.max(0, qtyM - (sent.get(k) ?? 0)), stockM: Math.max(0, stock.filter((s) => sameKey(s) === k).reduce((s, v) => s + v.qtyM, 0)) }; });
  return { order: o, lines: rows };
}
export interface Sale { id: string; no: number; date: string; partyId: string; orderId: string | null; deliveryId: string | null; net: number; cost: number; unknownM: number; estimated: boolean; lines: { productId: string; qtyM: number; net: number; cost: number }[]; lots: { lotId: string | null; net: number; cost: number }[] }
/** বিল ধরে নিট বিক্রি (VAT ও ফেরত বাদ) ও ওই মালের আসল খরচ। খরচ = লটের মোট খরচ × গেছে ÷ লটের ভালো পিস। */
export async function salesWithCost(x: Pick<Ctx, "db">, book: CostBook, from: string, to: string): Promise<Sale[]> {
  const inv = await x.db.invoice.findMany({ where: { status: { not: "cancelled" }, date: { gte: from, lte: to } }, orderBy: [{ date: "asc" }, { no: "asc" }] }), back = await x.db.salesReturn.findMany({ where: { date: { gte: from, lte: to } } });
  const src = new Map(inv.map((i) => [i.id, i])); for (const i of await x.db.invoice.findMany({ where: { id: { in: back.map((b) => b.invoiceId).filter((id) => !src.has(id)) } } })) src.set(i.id, i);
  const refs = [...inv.map((i) => i.deliveryId ?? i.id), ...back.map((b) => b.id)], moves = Map.groupBy(await x.db.finishedMove.findMany({ where: { refId: { in: refs }, kind: { in: ["delivery", "return"] } } }), (m) => m.refId!);
  const make = (id: string, i: (typeof inv)[number], date: string, sign: number, net: number, lines: SaleLine[]): Sale => {
    let cost = 0, unknownM = 0, estimated = false; const per = new Map<string, number>(), out: { lotId: string | null; key: string; qtyM: number; cost: number }[] = [], worth = Map.groupBy(lines, sameKey);
    for (const m of moves.get(id) ?? []) { const c = m.lotId ? book.lots.get(m.lotId) : null, q = -Number(m.qtyM); const row = { lotId: m.lotId, key: sameKey(m), qtyM: Math.abs(q), cost: 0 }; out.push(row); if (!c?.goodM) { unknownM += q; continue; } if (c.estimated) estimated = true; const a = mulDiv(c.total, q, c.goodM); cost += a; row.cost = a; per.set(m.productId, (per.get(m.productId) ?? 0) + a); }
    const parts = allocate(net, lines.map((l, k) => ({ code: String(k).padStart(4, "0"), weight: lineSum(l) }))), by = new Map<string, { productId: string; qtyM: number; net: number; cost: number }>();
    lines.forEach((l, k) => { const r = by.get(l.productId) ?? { productId: l.productId, qtyM: 0, net: 0, cost: per.get(l.productId) ?? 0 }; r.qtyM += sign * l.qtyM; r.net += parts[k]!; by.set(l.productId, r); });
    // প্রতি লটের বিক্রি: পরিমাণ × ওই মালের গড় দাম অনুপাতে, যোগফল ঠিক নিট বিক্রি
    const share = allocate(net, out.map((o, k) => { const g = worth.get(o.key) ?? [], n = g.reduce((s, l) => s + l.qtyM, 0); return { code: String(k).padStart(4, "0"), weight: n ? mulDiv(g.reduce((s, l) => s + lineSum(l), 0), o.qtyM, n) : 0 }; }));
    return { lots: out.length ? out.map((o, k) => ({ lotId: o.lotId, net: share[k]!, cost: o.cost })) : [{ lotId: null, net, cost: 0 }], id: i.id, no: i.no, date, partyId: i.partyId, orderId: i.orderId, deliveryId: i.deliveryId, net, cost, unknownM, estimated, lines: [...by.values()] };
  };
  return [...inv.map((i) => make(i.deliveryId ?? i.id, i, i.date, 1, Number(i.total) - Number(i.vat), i.lines as unknown as SaleLine[])), ...back.map((b) => make(b.id, src.get(b.invoiceId)!, b.date, -1, -(Number(b.amount) - Number(b.vat)), b.lines as unknown as SaleLine[]))];
}
export { lock as lockStock };
