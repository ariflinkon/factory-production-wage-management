import { z } from "zod";
import { mulDiv, quotePrice } from "@k/core";
import { After, bad, notFound, route, zDate, zId, zMoney, zQty, type Ctx } from "../lib/http.ts";
import { nextNo } from "../lib/ledger.ts";
import { costBook, materialPrices, planCost } from "../lib/cost.ts";
import { rateCards } from "../lib/work.ts";
import { lotMaterials } from "../lib/stock.ts";
import { quoteHtml, type Quote } from "../print/sales.ts";
import { letterhead, printFile, zPaper } from "./docs.ts";

route("get", "/api/costing", { perm: "profit.read", q: z.object({ status: z.enum(["open", "done"]).default("open") }) }, async (x) => {
  const book = await costBook(x, x.today), lots = await x.db.lot.findMany({ where: { status: x.q.status === "done" ? "done" : { in: ["running", "paused"] } }, orderBy: [{ doneDate: "desc" }, { createdAt: "desc" }], take: 100 }), p = new Map((await x.db.product.findMany()).map((v) => [v.id, v])), ready = { prices: await materialPrices(x), cards: await rateCards(x.db) }, plans = new Map<string, number>();
  // একই পণ্য, সাইজ ও রেসিপির পরিকল্পনা একবারই; ১,০০০ পিসে ধরে যাতে পয়সার ভগ্নাংশ না হারায়
  for (const l of lots) { const k = [l.productId, l.size, l.bomVersionId].join("|"); if (!plans.has(k)) plans.set(k, (await planCost(x, { productId: l.productId, size: l.size, bomVersionId: l.bomVersionId, qtyM: 1_000_000, date: l.startDate ?? x.today }, book, ready)).total); }
  const m = x.today.slice(0, 7), now = book.months.get(m) ?? { overhead: 0, overheadLeft: 0, wage: 0, wageLeft: 0, other: 0 };
  return { month: { period: m, ...now }, lots: lots.map((l) => { const c = book.lots.get(l.id)!; return { id: l.id, code: l.code, product: p.get(l.productId)?.name, unit: p.get(l.productId)?.unit, size: l.size, color: l.color, qtyM: l.qtyM, status: l.status, doneDate: l.doneDate, ...c, planPer: mulDiv(plans.get([l.productId, l.size, l.bomVersionId].join("|"))!, 1, 1000) }; }) };
});
/** পরিকল্পিত বনাম আসল, একই ভালো পিস ধরে; পার্থক্য কোন খাতে */
route("get", "/api/costing/:id", { perm: "profit.read" }, async (x) => {
  const l = await x.db.lot.findUnique({ where: { id: x.p.id! } }); if (!l) throw notFound(); const book = await costBook(x, x.today), c = book.lots.get(l.id); if (!c) throw notFound();
  const p = await x.db.product.findUniqueOrThrow({ where: { id: l.productId } }), plan = await planCost(x, { productId: l.productId, size: l.size, bomVersionId: l.bomVersionId, qtyM: c.goodM || Number(l.qtyM), date: l.startDate ?? x.today }, book);
  return { id: l.id, code: l.code, status: l.status, product: p.name, unit: p.unit, size: l.size, color: l.color, qtyM: l.qtyM, cost: c, plan, materials: await lotMaterials(x.db, l), rows: (["material", "wage", "sub", "overhead"] as const).map((k) => ({ key: k, plan: plan[k], actual: k === "overhead" ? c.overhead + c.direct : c[k], diff: (k === "overhead" ? c.overhead + c.direct : c[k]) - plan[k] })) };
});

/** ---------- দাম হিসাব ও কোটেশন ---------- */
route("get", "/api/quotes/plan", { perm: "profit.read", q: z.object({ productId: zId, size: z.string().max(20).optional(), qtyM: z.coerce.number().int().min(1).max(1e12) }) }, async (x) => { if (!(await x.db.product.count({ where: { id: x.q.productId } }))) throw notFound(); return planCost(x, { productId: x.q.productId, size: x.q.size || null, qtyM: x.q.qtyM, date: x.today }, await costBook(x, x.today)); });
const zQuote = z.object({ partyName: z.string().trim().min(1, "কার জন্য লিখুন।").max(120), date: zDate, productId: zId.nullish(), product: z.string().trim().min(1, "কোন মাল লিখুন।").max(120), unit: z.string().trim().max(20).default("পিস"), size: z.string().trim().max(20).nullish(), qtyM: zQty.min(1, "কত পিস লিখুন।"), material: zMoney, wage: zMoney, sub: zMoney.default(0), overhead: zMoney.default(0), other: zMoney.default(0), pct: z.number().min(0).max(1000), on: z.enum(["cost", "price"]), price: zMoney.nullish(), days: z.number().int().min(1).max(365).nullish(), note: z.string().trim().max(400).nullish() });
/** প্রতি পিসের দাম ওপরের পয়সায় নয়, কাছেরটিতে; মোট = প্রতি পিস × পিস, তাই কাগজে অঙ্ক মেলে */
export function priceOf(q: Pick<z.infer<typeof zQuote>, "material" | "wage" | "sub" | "overhead" | "other" | "pct" | "on" | "qtyM" | "price">) {
  const cost = q.material + q.wage + q.sub + q.overhead + q.other, r = quotePrice(cost, q.pct, q.on); if (!r) throw bad("দামের ওপর লাভ ১০০% বা তার বেশি হতে পারে না।", "Profit on price must be below 100%.");
  const price = q.price ?? mulDiv(r.price, 1000, q.qtyM), total = mulDiv(price, q.qtyM, 1000); return { cost, price, total, profit: total - cost };
}
route("post", "/api/quotes/calc", { perm: "profit.read", feature: "costing", body: zQuote.pick({ material: true, wage: true, sub: true, overhead: true, other: true, pct: true, on: true, qtyM: true, price: true }), readonlyOk: true }, async (x) => priceOf(x.body));
route("get", "/api/quotes", { perm: "profit.read" }, (x) => x.db.quotation.findMany({ orderBy: { no: "desc" }, take: 200 }));
route("get", "/api/quotes/:id", { perm: "profit.read" }, async (x) => { const q = await x.db.quotation.findUnique({ where: { id: x.p.id! } }); if (!q) throw notFound(); return q; });
route("post", "/api/quotes", { perm: "profit.read", feature: "costing", body: zQuote }, async (x) => { const r = priceOf(x.body), no = await nextNo(x.db, "quotation"), q = await x.db.quotation.create({ data: { no, partyName: x.body.partyName, date: x.body.date, productId: x.body.productId, data: { ...x.body, ...r } as any, cost: r.cost, price: r.price } as any }); await x.audit("create", "Quotation", q.id, null, { no, price: r.price }); return { id: q.id, no, ...r }; });
export async function quoteDoc(x: Pick<Ctx, "db" | "me">, id: string): Promise<Quote> { const q = await x.db.quotation.findUnique({ where: { id } }); if (!q) throw notFound(); const d = q.data as any; return { factory: await letterhead(x), no: q.no, date: q.date, partyName: q.partyName, product: d.product, unit: d.unit, size: d.size ?? null, qtyM: d.qtyM, price: Number(q.price), total: d.total, days: d.days ?? null, note: d.note ?? null }; }
route("get", "/api/quotes/:id/file", { perm: "profit.read", q: zPaper }, async (x) => { const d = await quoteDoc(x, x.p.id!); return new After(() => printFile(quoteHtml(d), x.q.size === "a5" ? "a5" : "a4", "pdf", "quotation")); });
