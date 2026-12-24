import { allocate, bomNeed, formatQty, issueValue, mulDiv, type BomLine } from "@k/core";
import type { Tx } from "@k/db";
import { bad, conflict, notFound, type Ctx } from "./http.ts";

/** একই মাল দুজন একসঙ্গে দিলে স্টক যেন ঋণাত্মক না হয়। id-র ক্রমে lock, তাই আটকে যায় না। */
export async function lockMaterials(tx: Tx, ids: string[]) {
  for (const id of [...new Set(ids)].sort()) await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 1)) IS NULL AS ok`;
}
export async function held(tx: Tx, materialId: string, owned = true) {
  const s = await tx.stockMove.aggregate({ where: { materialId, owned }, _sum: { qtyM: true, value: true } });
  return { qtyM: Number(s._sum.qtyM ?? 0), value: Number(s._sum.value ?? 0) };
}
export async function inWarehouse(tx: Tx, materialId: string, warehouseId: string, owned = true) {
  return Number((await tx.stockMove.aggregate({ where: { materialId, warehouseId, owned }, _sum: { qtyM: true } }))._sum.qtyM ?? 0);
}
async function batchesOf(tx: Tx, materialId: string, warehouseId: string, owned: boolean) {
  const g = await tx.stockMove.groupBy({ by: ["batch", "expiry"], where: { materialId, warehouseId, owned }, _sum: { qtyM: true } }) as any[];
  return g.map((r) => ({ batch: r.batch as string | null, expiry: r.expiry as string | null, qtyM: Number(r._sum.qtyM) })).filter((r) => r.qtyM > 0).sort((a, b) => ((a.expiry ?? "9") < (b.expiry ?? "9") ? -1 : (a.expiry ?? "9") > (b.expiry ?? "9") ? 1 : (a.batch ?? "") < (b.batch ?? "") ? -1 : 1));
}
export interface Out { materialId: string; warehouseId: string; qtyM: number; date: string; kind: string; owned?: boolean; lotId?: string | null; workerId?: string | null; partyId?: string | null; refId?: string; reason?: string | null; flags?: string[]; allowOver?: boolean; noValue?: boolean }
/** গুদাম থেকে মাল বের করার একমাত্র পথ: স্টকের বেশি নয়, দাম চলমান গড়ে, আগে মেয়াদ শেষের ব্যাচ */
export async function takeOut(x: Ctx, o: Out): Promise<{ value: number; ids: string[] }> {
  const owned = o.owned ?? true, m = await x.db.material.findUnique({ where: { id: o.materialId } });
  if (!m) throw notFound();
  await lockMaterials(x.db, [o.materialId]);
  const have = await inWarehouse(x.db, o.materialId, o.warehouseId, owned), flags = [...(o.flags ?? [])];
  if (o.qtyM > have) {
    if (!o.allowOver) {
      const bn = `${m.name}: স্টকে আছে ${formatQty(have)} ${m.unit}। এর বেশি দেওয়া যাবে না।`, en = `${m.name}: only ${formatQty(have, true)} in stock.`;
      // শুধু মালিক জেনেশুনে এগোতে পারেন
      if (x.me.role === "owner") throw conflict(bn + " স্টকের হিসাব পিছিয়ে থাকলে মালিক হিসেবে এগোতে পারেন।", en, "CONFIRM", { confirm: ["over_stock"], over: "stock" });
      throw bad(bn + " আগে কেনা মাল লিখুন, অথবা মালিককে বলুন।", en, "OVER_STOCK", { materialId: m.id, haveM: have });
    }
    flags.push("over_stock");
  }
  const total = await held(x.db, o.materialId, owned), value = owned && !o.noValue ? issueValue(total, o.qtyM) : 0;
  const parts: { batch: string | null; expiry: string | null; qtyM: number }[] = [];
  let left = o.qtyM;
  for (const b of await batchesOf(x.db, o.materialId, o.warehouseId, owned)) { if (!left) break; const q = Math.min(left, b.qtyM); parts.push({ ...b, qtyM: q }); left -= q; }
  if (left) { const loose = parts.find((p) => !p.batch && !p.expiry); if (loose) loose.qtyM += left; else parts.push({ batch: null, expiry: null, qtyM: left }); }
  const vals = allocate(value, parts.map((p, i) => ({ code: String(i).padStart(4, "0"), weight: p.qtyM }))), ids: string[] = [];
  for (const [i, p] of parts.entries()) {
    const old = p.expiry && p.expiry < o.date ? [...flags, "expired"] : flags;
    ids.push((await x.db.stockMove.create({ data: { materialId: o.materialId, warehouseId: o.warehouseId, date: o.date, kind: o.kind, qtyM: -p.qtyM, value: vals[i] ? -vals[i]! : 0, owned, lotId: o.lotId, workerId: o.workerId, partyId: o.partyId, batch: p.batch, expiry: p.expiry, refId: o.refId, reason: o.reason, flags: old, by: x.me.memberId } as any })).id);
  }
  return { value, ids };
}
/** লট বা কারিগরের কাছে এখনো কত আছে (দেওয়া − ফেরত) ও তার দাম */
export async function outWith(tx: Tx, where: { materialId: string; lotId?: string; workerId?: string; owned?: boolean }) {
  const s = await tx.stockMove.aggregate({ where: { ...where, kind: { in: OUT_KINDS } }, _sum: { qtyM: true, value: true } });
  return { qtyM: -Number(s._sum.qtyM ?? 0), value: -Number(s._sum.value ?? 0) };
}
/** উৎপাদনে যাওয়া-আসার ধরন; লটের মালের খরচও এগুলোর যোগ */
export const OUT_KINDS = ["issue", "return", "sub_out", "sub_back", "issue_price", "undo_issue"];
export const returnValue = (o: { qtyM: number; value: number }, backM: number) => (backM >= o.qtyM ? o.value : mulDiv(o.value, backM, o.qtyM));

export async function bomFor(tx: Tx, productId: string, size: string | null | undefined) {
  const all = await tx.bomVersion.findMany({ where: { productId, OR: [{ size: null }, ...(size ? [{ size }] : [])] }, orderBy: { version: "desc" } });
  return all.find((b) => b.size === size) ?? all.find((b) => b.size === null) ?? null;
}
export const linesOf = (b: { lines: unknown } | null) => (b?.lines ?? []) as unknown as BomLine[];
/** লটের নিয়ম বনাম আসল খরচ */
export async function lotMaterials(tx: Tx, lot: { id: string; qtyM: bigint; bomVersionId: string | null }) {
  const bom = lot.bomVersionId ? await tx.bomVersion.findUnique({ where: { id: lot.bomVersionId } }) : null;
  const g = await tx.stockMove.groupBy({ by: ["materialId", "owned"], where: { lotId: lot.id, kind: { in: OUT_KINDS } }, _sum: { qtyM: true, value: true } }) as any[];
  const ids = [...new Set([...linesOf(bom).map((l) => l.materialId), ...g.map((r) => r.materialId as string)])];
  const names = new Map((await tx.material.findMany({ where: { id: { in: ids } } })).map((m) => [m.id, m]));
  return ids.map((id) => {
    const l = linesOf(bom).find((v) => v.materialId === id), mine = g.filter((r) => r.materialId === id), usedM = -mine.reduce((s, r) => s + Number(r._sum.qtyM ?? 0), 0);
    const normM = l ? bomNeed(l, Number(lot.qtyM)) : null, limitM = l ? bomNeed(l, Number(lot.qtyM), bom!.wasteBp) : null;
    return { materialId: id, name: names.get(id)?.name, unit: names.get(id)?.unit, normM, limitM, usedM, excessM: normM === null ? 0 : Math.max(0, usedM - normM), over: limitM !== null && usedM > limitM, value: -mine.filter((r) => r.owned).reduce((s, r) => s + Number(r._sum.value ?? 0), 0) };
  });
}
