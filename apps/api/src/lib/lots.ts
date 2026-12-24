import { conflict, notFound, type Ctx } from "./http.ts";
import { nextNo } from "./ledger.ts";
import { bomFor } from "./stock.ts";
export const lockLot = (x: Pick<Ctx, "db">, id: string) => x.db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0)) IS NULL AS ok`;
export async function getLot(x: Pick<Ctx, "db">, id: string) { const l = await x.db.lot.findUnique({ where: { id } }); if (!l) throw notFound(); return l; }
/** লট তৈরির সময় রেসিপির তখনকার version বসে, পরে রেসিপি বদলালেও এই লট পুরোনোটিতেই থাকে */
export async function makeLot(x: Ctx, o: { productId: string; qtyM: number; orderId?: string | null; size?: string | null; color?: string | null; dueDate?: string | null; priority?: number; unitId?: string | null; parentId?: string | null; bomVersionId?: string | null; contractAmount?: number | null; contractTeamId?: string | null }) {
  const p = await x.db.product.findUnique({ where: { id: o.productId } }); if (!p) throw notFound();
  if (!(await x.db.productStep.count({ where: { productId: p.id } }))) throw conflict(`"${p.name}" পণ্যে কোনো ধাপ নেই। আগে পণ্যের ধাপ দিন।`, "This product has no steps yet.");
  const code = "L" + String(await nextNo(x.db, "lot")).padStart(3, "0"), bom = o.bomVersionId === undefined ? (await bomFor(x.db, p.id, o.size))?.id : o.bomVersionId;
  const l = await x.db.lot.create({ data: { ...o, size: o.size || null, color: o.color || null, code, bomVersionId: bom ?? null } as any });
  await x.audit("create", "Lot", l.id, null, { ...o, code }); return l;
}
/** লটের কোনো কাজ, মাল বা বাইরের পাঠানো আছে কি না */
export async function lotUsed(x: Pick<Ctx, "db">, id: string) {
  return !!((await x.db.workEntry.count({ where: { lotId: id, status: { not: "corrected" } } })) || (await x.db.stockMove.count({ where: { lotId: id } })) || (await x.db.subJob.count({ where: { lotId: id } })));
}
