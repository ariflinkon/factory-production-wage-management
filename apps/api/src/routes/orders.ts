import { z } from "zod";
import { bn, canMove, mulDiv } from "@k/core";
import { bad, conflict, notFound, route, zDate, zId, zMoney, zQty, type Ctx } from "../lib/http.ts";
import { nextNo } from "../lib/ledger.ts";
import { partyMoney } from "../lib/money.ts";
import { decodeUpload, saveFile } from "../lib/files.ts";
import { makeLot } from "../lib/lots.ts";
import { lotBoard, orderRisk } from "./overview.ts";
import { materialNeed } from "./stock.ts";

const zLine = z.object({ productId: zId, size: z.string().trim().max(20).nullish(), color: z.string().trim().max(40).nullish(), qtyM: zQty.min(1, "পরিমাণ লিখুন।"), price: zMoney });
const zOrder = z.object({ partyId: zId, date: zDate, dueDate: zDate.nullish(), lines: z.array(zLine).min(1, "কোন পণ্য কত পিস লিখুন।").max(300), discount: zMoney.default(0), note: z.string().max(500).nullish(), jobWork: z.boolean().default(false) });
export const lineTotal = (l: { qtyM: number | bigint; price: number | bigint }) => mulDiv(Number(l.qtyM), Number(l.price), 1000);
export const orderTotal = (lines: { qtyM: number | bigint; price: number | bigint }[], discount: number | bigint) => lines.reduce((s, l) => s + lineTotal(l), 0) - Number(discount);
async function check(x: Ctx, b: z.infer<typeof zOrder>) {
  const p = await x.db.party.findUnique({ where: { id: b.partyId } }); if (!p) throw notFound();
  if (b.dueDate && b.dueDate < b.date) throw bad("ডেলিভারির তারিখ অর্ডারের তারিখের আগে হতে পারে না।", "Delivery cannot be before the order date.");
  if (orderTotal(b.lines, b.discount) < 0) throw bad("ছাড় মোট দামের চেয়ে বেশি।", "The discount is more than the total.");
  const have = new Set((await x.db.product.findMany({ where: { id: { in: b.lines.map((l) => l.productId) } }, select: { id: true } })).map((v) => v.id));
  if (b.lines.some((l) => !have.has(l.productId))) throw notFound();
}
/** দাম ও টাকা শুধু যার বিক্রি দেখার অনুমতি আছে তার কাছে যায় */
const strip = (x: Ctx, o: any) => { if (x.can("sales.read")) return o; const { advance: _a, discount: _d, total: _t, ...rest } = o; return rest; };
route("get", "/api/orders", { perm: "production.read", q: z.object({ status: z.string().max(20).optional() }) }, async (x) => {
  const live = ["quotation", "confirmed", "production", "part_delivered"], list = await x.db.order.findMany({ where: { status: x.q.status === "old" ? { in: ["done", "cancelled"] } : { in: live } }, orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }], take: 300 }), ids = list.map((o) => o.id);
  const [lines, parties, products, risk] = [await x.db.orderLine.findMany({ where: { orderId: { in: ids } } }), new Map((await x.db.party.findMany({ select: { id: true, name: true } })).map((p) => [p.id, p.name])), new Map((await x.db.product.findMany({ select: { id: true, name: true } })).map((p) => [p.id, p.name])), new Map((await orderRisk(x)).map((r) => [r.id, r]))];
  return list.map((o) => { const own = lines.filter((l) => l.orderId === o.id), r = risk.get(o.id) as any; return strip(x, { id: o.id, code: o.code, date: o.date, dueDate: o.dueDate, status: o.status, sampleStatus: o.sampleStatus, jobWork: o.jobWork, party: parties.get(o.partyId), products: [...new Set(own.map((l) => products.get(l.productId)))], qtyM: own.reduce((s, l) => s + Number(l.qtyM), 0), doneM: r?.doneM ?? null, late: !!r?.late, needDays: r?.needDays ?? null, daysLeft: r?.daysLeft ?? null, advance: o.advance, discount: o.discount, total: orderTotal(own, o.discount) }); });
});
route("get", "/api/orders/:id", { perm: "production.read" }, async (x) => {
  const o = await x.db.order.findUnique({ where: { id: x.p.id! } }); if (!o) throw notFound();
  const [lines, party, products, lots, risk] = [await x.db.orderLine.findMany({ where: { orderId: o.id }, orderBy: { createdAt: "asc" } }), await x.db.party.findUnique({ where: { id: o.partyId } }), new Map((await x.db.product.findMany({ select: { id: true, name: true, unit: true } })).map((p) => [p.id, p])), await lotBoard(x, { orderId: o.id, status: { not: "cancelled" } }), (await orderRisk(x)).find((r) => r.id === o.id)];
  const rows = lines.map((l) => { const same = lots.filter((v) => v.productId === l.productId && (v.size ?? "") === (l.size ?? "") && (v.color ?? "") === (l.color ?? "")); return { id: l.id, productId: l.productId, product: products.get(l.productId)?.name, unit: products.get(l.productId)?.unit, size: l.size, color: l.color, qtyM: Number(l.qtyM), lotM: same.reduce((s, v) => s + Number(v.qtyM), 0), doneM: same.reduce((s, v) => s + v.doneM, 0), ...(x.can("sales.read") ? { price: Number(l.price), total: lineTotal(l) } : {}) }; });
  return strip(x, { ...o, party: party?.name, lines: rows, lots: lots.map((l) => ({ id: l.id, code: l.code, product: l.product, size: l.size, color: l.color, qtyM: l.qtyM, status: l.status, doneM: l.doneM, at: l.steps.find((s) => s.stepId === l.at)?.name, since: l.since })), risk: risk ?? null, total: orderTotal(lines, o.discount), ...(x.can("stock.read") ? { need: await materialNeed(x, o.id) } : {}) });
});
route("post", "/api/orders", { perm: "sales.write", feature: "production", body: zOrder.extend({ status: z.enum(["quotation", "confirmed"]).default("confirmed"), advance: zMoney.default(0), accountId: zId.nullish(), photo: z.string().optional() }) }, async (x) => {
  const { lines, advance, accountId, photo, ...o } = x.body; await check(x, x.body);
  if (o.status === "quotation" && advance) throw bad("কোটেশনে অগ্রিম নয়। আগে অর্ডার পাকা করুন।", "Confirm the order before taking an advance.");
  const code = "ORD" + String(await nextNo(x.db, "order")).padStart(3, "0"), r = await x.db.order.create({ data: { ...o, code, advance } as any });
  await x.db.orderLine.createMany({ data: lines.map((l) => ({ ...l, size: l.size || null, color: l.color || null, orderId: r.id })) as any });
  if (photo) await x.db.order.update({ where: { id: r.id }, data: { samplePhoto: (await saveFile(x.db, x.me.factoryId, decodeUpload(photo), "order", r.id, x.me.memberId)).id, sampleStatus: "sent" } });
  await partyMoney(x, { partyId: o.partyId, dir: "in", amount: advance, accountId, date: o.date, kind: "order_advance", refType: "Order", refId: r.id, note: `অর্ডার ${code}` });
  await x.audit("create", "Order", r.id, null, { ...o, code, advance, lines }); return { id: r.id, code };
});
route("put", "/api/orders/:id", { perm: "sales.write", feature: "production", body: zOrder }, async (x) => {
  const { lines, ...o } = x.body, old = await x.db.order.findUnique({ where: { id: x.p.id! } }); if (!old) throw notFound();
  if (["done", "cancelled"].includes(old.status)) throw conflict("শেষ বা বাতিল অর্ডার বদলানো যায় না।", "A closed order cannot be changed.");
  if (old.partyId !== o.partyId && Number(old.advance)) throw conflict("অগ্রিম নেওয়া হয়ে গেছে, তাই ক্রেতা বদলানো যাবে না।", "The buyer cannot change after an advance.");
  await check(x, x.body); const before = await x.db.orderLine.findMany({ where: { orderId: old.id } });
  await x.db.order.update({ where: { id: old.id }, data: o }); await x.db.orderLine.deleteMany({ where: { orderId: old.id } });
  await x.db.orderLine.createMany({ data: lines.map((l) => ({ ...l, size: l.size || null, color: l.color || null, orderId: old.id })) as any });
  await x.audit("update", "Order", old.id, { ...old, lines: before }, x.body);
});
route("post", "/api/orders/:id/move", { perm: "sales.write", feature: "production", body: z.object({ to: z.enum(["confirmed", "production", "done", "cancelled"]), reason: z.string().trim().max(200).nullish() }) }, async (x) => {
  const o = await x.db.order.findUnique({ where: { id: x.p.id! } }), to = x.body.to; if (!o) throw notFound();
  if (!canMove("order", o.status, to)) throw conflict("এই অবস্থা থেকে সেখানে যাওয়া যায় না। পেজটি আবার খুলুন।", "That step is not possible now.", "BAD_STATE");
  if (to === "cancelled") {
    if (!x.body.reason) throw bad("বাতিলের কারণ লিখুন।", "Write why it is cancelled.");
    if (await x.db.lot.count({ where: { orderId: o.id, status: { in: ["running", "paused"] } } })) throw conflict("এই অর্ডারের লটে কাজ চলছে। আগে লট শেষ করুন বা অর্ডার থেকে সরান।", "Lots of this order are running.");
    await x.db.lot.updateMany({ where: { orderId: o.id, status: "created" }, data: { status: "cancelled", statusAt: new Date() } });
  }
  await x.db.order.update({ where: { id: o.id }, data: { status: to, cancelReason: to === "cancelled" ? x.body.reason : null } });
  await x.audit("move", "Order", o.id, { status: o.status }, x.body);
});
route("post", "/api/orders/:id/sample", { perm: "sales.write", feature: "production", body: z.object({ status: z.enum(["none", "making", "sent", "approved", "rejected"]), photo: z.string().optional() }) }, async (x) => {
  const o = await x.db.order.findUnique({ where: { id: x.p.id! } }); if (!o) throw notFound();
  await x.db.order.update({ where: { id: o.id }, data: { sampleStatus: x.body.status, ...(x.body.photo ? { samplePhoto: (await saveFile(x.db, x.me.factoryId, decodeUpload(x.body.photo), "order", o.id, x.me.memberId)).id } : {}) } });
  await x.audit("sample", "Order", o.id, { sampleStatus: o.sampleStatus }, { status: x.body.status });
});
route("post", "/api/orders/:id/advance", { perm: "sales.write", feature: "production", body: z.object({ amount: zMoney.min(1, "টাকার অঙ্ক লিখুন।"), date: zDate, accountId: zId.nullish() }) }, async (x) => {
  const o = await x.db.order.findUnique({ where: { id: x.p.id! } }); if (!o) throw notFound();
  if (["quotation", "cancelled"].includes(o.status)) throw conflict("পাকা অর্ডারে অগ্রিম নেওয়া যায়।", "Confirm the order first.");
  await partyMoney(x, { ...x.body, partyId: o.partyId, dir: "in", kind: "order_advance", refType: "Order", refId: o.id, note: `অর্ডার ${o.code}` });
  await x.db.order.update({ where: { id: o.id }, data: { advance: { increment: x.body.amount } } }); await x.audit("advance", "Order", o.id, null, x.body);
});
/** অর্ডারের প্রতি সাইজ ও রঙের জন্য লট। lotSizeM দিলে বড় সংখ্যা কয়েক লটে ভাগ হয়। */
route("post", "/api/orders/:id/lots", { perm: "production.write", feature: "production", body: z.object({ lotSizeM: zQty.nullish(), unitId: zId.nullish() }) }, async (x) => {
  const o = await x.db.order.findUnique({ where: { id: x.p.id! } }); if (!o) throw notFound();
  if (!["confirmed", "production", "part_delivered"].includes(o.status)) throw conflict("আগে অর্ডার পাকা করুন, তারপর লট বানান।", "Confirm the order first.");
  if (o.sampleStatus === "rejected") throw conflict("ক্রেতা নমুনা ফেরত দিয়েছেন। আগে নমুনা অনুমোদন নিন।", "The sample was rejected.");
  const lines = await x.db.orderLine.findMany({ where: { orderId: o.id }, orderBy: { createdAt: "asc" } }), lots = await x.db.lot.findMany({ where: { orderId: o.id, status: { not: "cancelled" } } }), out: string[] = [];
  for (const g of Map.groupBy(lines, (l) => [l.productId, l.size ?? "", l.color ?? ""].join("|")).values()) {
    const l = g[0]!; let left = g.reduce((s, v) => s + Number(v.qtyM), 0) - lots.filter((v) => v.productId === l.productId && (v.size ?? "") === (l.size ?? "") && (v.color ?? "") === (l.color ?? "")).reduce((s, v) => s + Number(v.qtyM), 0);
    const each = x.body.lotSizeM || left; if (left > 0 && left / each > 60) throw bad("এত ছোট লটে ভাগ করলে অনেক বেশি লট হবে। প্রতি লটে বেশি পিস দিন।", "That makes too many lots.");
    while (left > 0) { const q = Math.min(left, each); out.push((await makeLot(x, { productId: l.productId, orderId: o.id, size: l.size, color: l.color, qtyM: q, dueDate: o.dueDate, unitId: x.body.unitId })).code); left -= q; }
  }
  if (!out.length) throw conflict("এই অর্ডারের সব পিসের লট আগেই বানানো আছে।", "All pieces already have lots.");
  if (o.status === "confirmed") await x.db.order.update({ where: { id: o.id }, data: { status: "production" } });
  return { lots: out, text: `${bn(out.length)}টি লট তৈরি` };
});
