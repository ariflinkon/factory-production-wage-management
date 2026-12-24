import { z } from "zod";
import { canMove, daysBetween, formatTaka, mulDiv } from "@k/core";
import { After, bad, conflict, notFound, route, zDate, zId, zMoney, zQty, type Ctx } from "../lib/http.ts";
import { balance, balances, nextNo, openPeriod, post } from "../lib/ledger.ts";
import { undoLedger } from "../lib/money.ts";
import { costBook } from "../lib/cost.ts";
import { finished, lineSum, orderLeft, sameKey, shipOut, type SaleLine } from "../lib/sales.ts";
import { settingsOf } from "../lib/setup.ts";
import { open } from "../lib/crypto.ts";
import { letterhead, printFile, zPaper } from "./docs.ts";
import { billHtml, type Bill } from "../print/sales.ts";

const zLines = z.array(z.object({ productId: zId, size: z.string().trim().max(20).nullish(), color: z.string().trim().max(40).nullish(), qtyM: zQty.min(1, "কত পিস লিখুন।"), price: zMoney.default(0) })).min(1, "কোন মাল কত পিস লিখুন।").max(200);
async function named(x: Ctx, lines: z.infer<typeof zLines>): Promise<SaleLine[]> {
  const p = new Map((await x.db.product.findMany({ where: { id: { in: lines.map((l) => l.productId) } } })).map((v) => [v.id, v]));
  return lines.map((l) => { const v = p.get(l.productId); if (!v) throw notFound(); return { productId: l.productId, name: v.name, unit: v.unit, size: l.size || null, color: l.color || null, qtyM: l.qtyM, price: l.price }; });
}
const notFuture = async (x: Ctx, date: string) => { if (date > x.today) throw bad("সামনের তারিখ দেওয়া যায় না।", "The date is in the future."); await openPeriod(x, date); };

/** ---------- তৈরি মাল ---------- */
route("get", "/api/finished", { perm: "production.read" }, async (x) => {
  const rows = await finished(x), p = new Map((await x.db.product.findMany()).map((v) => [v.id, v])), book = x.can("profit.read") ? await costBook(x, x.today) : null;
  return [...Map.groupBy(rows, sameKey).values()].map((g) => { const f = g[0]!, qtyM = g.reduce((s, r) => s + r.qtyM, 0); let value = 0, unknownM = 0; if (book) for (const r of g) { const c = r.lotId ? book.lots.get(r.lotId) : null; if (c?.goodM) value += mulDiv(c.total, r.qtyM, c.goodM); else unknownM += r.qtyM; } return { key: sameKey(f), productId: f.productId, name: p.get(f.productId)?.name, unit: p.get(f.productId)?.unit, size: f.size, color: f.color, qtyM, ...(x.can("sales.read") ? { price: p.get(f.productId)?.salePrice ?? null } : {}), ...(book ? { value, unknownM } : {}) }; }).filter((r) => r.qtyM !== 0).sort((a, b) => sameKey(a).localeCompare(sameKey(b)));
});
/** সফটওয়্যার চালুর আগের তৈরি মাল, গুনে মেলানো বা নষ্ট */
route("post", "/api/finished/adjust", { perm: "production.write", feature: "costing", body: z.object({ productId: zId, size: z.string().trim().max(20).nullish(), color: z.string().trim().max(40).nullish(), kind: z.enum(["opening", "count", "waste"]), qtyM: zQty, date: zDate, note: z.string().trim().max(200).nullish() }) }, async (x) => {
  const b = x.body; await notFuture(x, b.date); const [l] = await named(x, [{ ...b, price: 0, qtyM: Math.max(1, b.qtyM) }]), have = (await finished(x)).filter((r) => sameKey(r) === sameKey(b)).reduce((s, r) => s + r.qtyM, 0), diff = b.kind === "opening" ? b.qtyM : b.kind === "waste" ? -b.qtyM : b.qtyM - have;
  if (!diff) throw bad("স্টক আগেই এত আছে, বদলানোর কিছু নেই।", "The stock already matches.");
  if (b.kind !== "opening" && !b.note) throw bad("কেন বদলাচ্ছেন লিখুন।", "Write the reason.");
  const id = crypto.randomUUID();
  if (diff < 0) await shipOut(x, { lines: [{ ...l!, qtyM: -diff }], date: b.date, kind: b.kind, refId: id, note: b.note ?? undefined }); else await x.db.finishedMove.create({ data: { productId: l!.productId, size: l!.size, color: l!.color, date: b.date, qtyM: diff, kind: b.kind, refId: id, note: b.note, by: x.me.memberId } as any });
  await x.audit(b.kind, "FinishedMove", id, { qtyM: have }, b);
});

/** ---------- চালান ও বিল ---------- */
/** ক্রেতার বাকির সীমা: মালিক জেনেশুনে পার হতে পারেন, অন্যরা পারেন না */
async function checkLimit(x: Ctx, partyId: string, add: number, confirmed: boolean) {
  const p = await x.db.party.findUniqueOrThrow({ where: { id: partyId } }); if (p.creditLimit === null) return;
  const now = await balance(x.db, "party", partyId), next = now + add; if (next <= Number(p.creditLimit) || add <= 0) return;
  const bn = `${p.name}-এর বাকির সীমা ${formatTaka(Number(p.creditLimit))}। এই বিলে বাকি হবে ${formatTaka(next)}।`;
  if (x.me.role !== "owner") throw conflict(bn + " আগে টাকা নিন, অথবা মালিককে জানান।", "This goes over the buyer's credit limit.", "CREDIT_LIMIT");
  if (!confirmed) throw conflict(bn + " তবু এগোবেন?", "This goes over the buyer's credit limit.", "CONFIRM", { confirm: ["credit_limit"] });
}
async function bill(x: Ctx, o: { partyId: string; orderId: string | null; deliveryId: string | null; date: string; dueDate?: string | null; lines: SaleLine[]; discount: number; confirm: boolean }) {
  const { wage } = await settingsOf(x.db, x.me.factoryId), subtotal = o.lines.reduce((s, l) => s + lineSum(l), 0);
  if (!subtotal) throw bad("বিলে দাম নেই। প্রতি মালের দাম লিখুন।", "Enter the prices.");
  if (o.discount > subtotal) throw bad("ছাড় মোট দামের চেয়ে বেশি।", "The discount is more than the total.");
  if (o.dueDate && o.dueDate < o.date) throw bad("টাকা দেওয়ার তারিখ বিলের তারিখের আগে হতে পারে না।", "The due date is before the bill date.");
  const vatBp = wage.vatOn ? wage.vatBp : 0, vat = mulDiv(subtotal - o.discount, vatBp, 10_000), total = subtotal - o.discount + vat;
  await checkLimit(x, o.partyId, total, o.confirm);
  const no = await nextNo(x.db, "invoice"), i = await x.db.invoice.create({ data: { no, partyId: o.partyId, orderId: o.orderId, deliveryId: o.deliveryId, date: o.date, dueDate: o.dueDate, lines: o.lines as any, subtotal, discount: o.discount, vatBp, vat, total } as any });
  await post(x.db, x.me.memberId, [{ book: "party", subjectId: o.partyId, date: o.date, amount: total, kind: "sale", refType: "Invoice", refId: i.id, note: `বিল ${no}` }]);
  await x.audit("create", "Invoice", i.id, null, { no, total, discount: o.discount }); return { invoiceId: i.id, invoiceNo: no, total };
}
/** অর্ডারের ছাড় বিলে বিলে ভাগ: এ পর্যন্ত পাঠানো মালের অনুপাতে, আগে দেওয়া ছাড় বাদে */
async function shareDiscount(x: Ctx, orderId: string, now: number) {
  const o = await x.db.order.findUniqueOrThrow({ where: { id: orderId } }); if (!Number(o.discount)) return 0;
  const all = (await x.db.orderLine.findMany({ where: { orderId } })).reduce((s, l) => s + mulDiv(Number(l.qtyM), Number(l.price), 1000), 0), old = await x.db.invoice.findMany({ where: { orderId, status: { not: "cancelled" } } }), upto = old.reduce((s, i) => s + Number(i.subtotal), 0) + now;
  return Math.max(0, Math.min(now, mulDiv(Number(o.discount), Math.min(upto, all), Math.max(1, all)) - old.reduce((s, i) => s + Number(i.discount), 0)));
}
route("get", "/api/orders/:id/left", { perm: "sales.read" }, async (x) => { const r = await orderLeft(x, x.p.id!), now = r.lines.reduce((s, l) => s + lineSum({ qtyM: Math.min(l.leftM, l.stockM), price: l.price }), 0); return { orderId: r.order.id, code: r.order.code, partyId: r.order.partyId, status: r.order.status, lines: r.lines, discount: await shareDiscount(x, r.order.id, now) }; });
route("post", "/api/deliveries", { perm: "sales.write", feature: "costing", body: z.object({ id: zId, partyId: zId, orderId: zId.nullish(), date: zDate, lines: zLines, vehicle: z.string().trim().max(60).nullish(), note: z.string().trim().max(300).nullish(), bill: z.boolean().default(true), discount: zMoney.nullish(), dueDate: zDate.nullish(), confirm: z.boolean().default(false) }) }, async (x) => {
  const b = x.body; const old = await x.db.delivery.findUnique({ where: { id: b.id } }); if (old) return { id: old.id, no: old.no, again: true };
  await notFuture(x, b.date); const party = await x.db.party.findUnique({ where: { id: b.partyId } }); if (!party) throw notFound();
  const lines = await named(x, b.lines); let full = false, status: string | null = null;
  if (b.orderId) {
    await x.db.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${b.orderId}::uuid AND "factoryId" = current_factory() FOR UPDATE`;
    const o = await orderLeft(x, b.orderId); if (o.order.partyId !== b.partyId) throw bad("অর্ডারটি অন্য ক্রেতার।", "The order is for another buyer.");
    if (!["confirmed", "production", "part_delivered"].includes(o.order.status)) throw conflict("এই অর্ডারে এখন ডেলিভারি দেওয়া যায় না। অর্ডারের অবস্থা দেখুন।", "This order cannot be delivered now.", "BAD_STATE");
    const now = new Map([...Map.groupBy(lines, sameKey)].map(([k, g]) => [k, g.reduce((s, l) => s + l.qtyM, 0)])), extra = [...now].filter(([k, q]) => q > (o.lines.find((l) => sameKey(l) === k)?.leftM ?? 0));
    if (extra.length && !b.confirm) throw conflict("অর্ডারে যত বাকি তার চেয়ে বেশি পাঠাচ্ছেন। ঠিক আছে?", "This is more than the order needs.", "CONFIRM", { confirm: ["over_order"] });
    full = o.lines.every((l) => (now.get(sameKey(l)) ?? 0) >= l.leftM); status = o.order.status;
  }
  const no = await nextNo(x.db, "delivery");
  await x.db.delivery.create({ data: { id: b.id, no, partyId: b.partyId, orderId: b.orderId, date: b.date, lines: lines as any, vehicle: b.vehicle, note: b.note } as any });
  await shipOut(x, { lines, date: b.date, kind: "delivery", refId: b.id, over: b.confirm && x.me.role === "owner" });
  if (b.orderId && status && status !== "part_delivered") { if (!canMove("order", status, "part_delivered") && !canMove("order", status, "production")) throw conflict("অর্ডারের অবস্থা বদলেছে। পেজটি আবার খুলুন।", "The order changed.", "BAD_STATE"); await x.db.order.update({ where: { id: b.orderId }, data: { status: "part_delivered" } }); }
  await x.audit("create", "Delivery", b.id, null, { no, lines: lines.map((l) => ({ name: l.name, size: l.size, qtyM: l.qtyM })) });
  const inv = b.bill ? await bill(x, { partyId: b.partyId, orderId: b.orderId ?? null, deliveryId: b.id, date: b.date, dueDate: b.dueDate, lines, discount: b.discount ?? (b.orderId ? await shareDiscount(x, b.orderId, lines.reduce((s, l) => s + lineSum(l), 0)) : 0), confirm: b.confirm }) : {};
  return { id: b.id, no, full, ...inv };
});
const list = async (x: Ctx, rows: { partyId: string; orderId: string | null }[]) => ({ party: new Map((await x.db.party.findMany({ where: { id: { in: rows.map((r) => r.partyId) } }, select: { id: true, name: true } })).map((p) => [p.id, p.name])), order: new Map((await x.db.order.findMany({ where: { id: { in: rows.map((r) => r.orderId).filter(Boolean) as string[] } }, select: { id: true, code: true } })).map((o) => [o.id, o.code])) });
const zList = z.object({ partyId: zId.optional(), orderId: zId.optional(), before: z.coerce.number().int().optional() });
/** নম্বর ধারাবাহিক; বাতিলগুলোও তালিকায় থাকে */
route("get", "/api/deliveries", { perm: "sales.read", q: zList }, async (x) => {
  const rows = await x.db.delivery.findMany({ where: { ...(x.q.partyId ? { partyId: x.q.partyId } : {}), ...(x.q.orderId ? { orderId: x.q.orderId } : {}), ...(x.q.before ? { no: { lt: x.q.before } } : {}) }, orderBy: { no: "desc" }, take: 100 }), n = await list(x, rows), inv = new Map((await x.db.invoice.findMany({ where: { deliveryId: { in: rows.map((r) => r.id) }, status: { not: "cancelled" } } })).map((i) => [i.deliveryId!, { id: i.id, no: i.no }]));
  return rows.map((r) => ({ ...r, party: n.party.get(r.partyId), order: r.orderId ? n.order.get(r.orderId) : null, qtyM: (r.lines as unknown as SaleLine[]).reduce((s, l) => s + l.qtyM, 0), invoice: inv.get(r.id) ?? null }));
});
route("post", "/api/deliveries/:id/bill", { perm: "sales.write", feature: "costing", body: z.object({ lines: zLines.optional(), date: zDate, dueDate: zDate.nullish(), discount: zMoney.default(0), confirm: z.boolean().default(false) }) }, async (x) => {
  const d = await x.db.delivery.findUnique({ where: { id: x.p.id! } }); if (!d) throw notFound(); await notFuture(x, x.body.date); await x.db.$queryRaw`SELECT 1 FROM "Delivery" WHERE "id" = ${d.id}::uuid AND "factoryId" = current_factory() FOR UPDATE`;
  if (d.status === "cancelled") throw conflict("বাতিল চালানের বিল হয় না।", "This challan is cancelled."); if (await x.db.invoice.count({ where: { deliveryId: d.id, status: { not: "cancelled" } } })) throw conflict("এই চালানের বিল আগেই হয়েছে।", "This challan is already billed.");
  const own = d.lines as unknown as SaleLine[], price = new Map((x.body.lines ?? []).map((l) => [sameKey(l), l.price])), lines = own.map((l) => ({ ...l, price: price.get(sameKey(l)) ?? l.price }));
  return bill(x, { partyId: d.partyId, orderId: d.orderId, deliveryId: d.id, date: x.body.date, dueDate: x.body.dueDate, lines, discount: x.body.discount, confirm: x.body.confirm });
});
const zWhy = z.object({ reason: z.string().trim().min(2, "কেন বাতিল লিখুন।").max(200) });
route("post", "/api/deliveries/:id/cancel", { perm: "sales.write", feature: "costing", body: zWhy }, async (x) => {
  await x.db.$queryRaw`SELECT 1 FROM "Delivery" WHERE "id" = ${x.p.id!}::uuid AND "factoryId" = current_factory() FOR UPDATE`;
  const d = await x.db.delivery.findUnique({ where: { id: x.p.id! } }); if (!d) throw notFound(); if (d.status === "cancelled") return { again: true }; await openPeriod(x, d.date);
  const inv = await x.db.invoice.findFirst({ where: { deliveryId: d.id, status: { not: "cancelled" } } }); if (inv) throw conflict(`এই চালানের বিল ${inv.no} আছে। আগে বিল বাতিল করুন।`, "Cancel its bill first.");
  if (d.orderId && (await x.db.order.findUnique({ where: { id: d.orderId } }))?.status === "done") throw conflict("অর্ডার সম্পন্ন হয়ে গেছে। মাল ফেরত এলে ফেরত লিখুন।", "The order is complete. Record a return instead.");
  await x.db.finishedMove.createMany({ data: (await x.db.finishedMove.findMany({ where: { refId: d.id, kind: "delivery" } })).map((m) => ({ productId: m.productId, size: m.size, color: m.color, lotId: m.lotId, date: d.date, qtyM: -Number(m.qtyM), kind: "undo", refId: d.id, by: x.me.memberId })) as any });
  await x.db.delivery.update({ where: { id: d.id }, data: { status: "cancelled", cancelReason: x.body.reason } }); await x.audit("cancel", "Delivery", d.id, { no: d.no }, x.body);
});

/** ---------- বিলের তালিকা, বাতিল ও ফেরত ---------- */
/** জমা টাকা পুরোনো বিল আগে শোধ করে; কোন বিলের কত বাকি এভাবে বের হয়। যোগফল = ক্রেতার ledger-এর বাকি। */
export async function openBills(x: Pick<Ctx, "db">, partyId?: string) {
  const inv = await x.db.invoice.findMany({ where: { status: { not: "cancelled" }, ...(partyId ? { partyId } : {}) }, orderBy: [{ date: "asc" }, { no: "asc" }] }), bal = await balances(x.db, "party"), out = new Map<string, { bills: { id: string; no: number; date: string; dueDate: string | null; total: number; left: number }[]; other: number; balance: number }>();
  for (const id of partyId ? [partyId] : new Set([...bal.keys(), ...inv.map((i) => i.partyId)])) {
    const balanceNow = bal.get(id) ?? 0; let left = Math.max(0, balanceNow);
    // শেষের বিলগুলোই বাকি থাকে, তাই পেছন থেকে ভাগ
    const bills = inv.filter((i) => i.partyId === id).reverse().map((i) => { const l = Math.min(left, Number(i.total)); left -= l; return { id: i.id, no: i.no, date: i.date, dueDate: i.dueDate, total: Number(i.total), left: l }; }).reverse();
    out.set(id, { bills, other: left, balance: balanceNow });
  }
  return out;
}
route("get", "/api/invoices", { perm: "sales.read", q: zList }, async (x) => {
  const rows = await x.db.invoice.findMany({ where: { ...(x.q.partyId ? { partyId: x.q.partyId } : {}), ...(x.q.orderId ? { orderId: x.q.orderId } : {}), ...(x.q.before ? { no: { lt: x.q.before } } : {}) }, orderBy: { no: "desc" }, take: 100 }), n = await list(x, rows), open = await openBills(x), back = await x.db.salesReturn.findMany({ where: { invoiceId: { in: rows.map((r) => r.id) } } });
  return rows.map((r) => ({ ...r, party: n.party.get(r.partyId), order: r.orderId ? n.order.get(r.orderId) : null, left: r.status === "cancelled" ? 0 : (open.get(r.partyId)?.bills.find((b) => b.id === r.id)?.left ?? 0), returned: back.filter((b) => b.invoiceId === r.id).reduce((s, b) => s + Number(b.amount), 0), late: r.status !== "cancelled" && !!r.dueDate && r.dueDate < x.today }));
});
route("post", "/api/invoices/:id/cancel", { perm: "sales.write", feature: "costing", body: zWhy }, async (x) => {
  await x.db.$queryRaw`SELECT 1 FROM "Invoice" WHERE "id" = ${x.p.id!}::uuid AND "factoryId" = current_factory() FOR UPDATE`;
  const i = await x.db.invoice.findUnique({ where: { id: x.p.id! } }); if (!i) throw notFound(); if (i.status === "cancelled") return { again: true }; await openPeriod(x, i.date);
  if (await x.db.salesReturn.count({ where: { invoiceId: i.id } })) throw conflict("এই বিলে মাল ফেরত লেখা আছে, তাই বাতিল করা যাবে না।", "This bill has a return.");
  await undoLedger(x, "Invoice", i.id, i.date, `বিল ${i.no} বাতিল`); await x.db.invoice.update({ where: { id: i.id }, data: { status: "cancelled", cancelReason: x.body.reason } }); await x.audit("cancel", "Invoice", i.id, { no: i.no, total: i.total }, x.body);
});
route("get", "/api/invoices/:id/returnable", { perm: "sales.read" }, async (x) => { const { rows } = await returnable(x, x.p.id!); return rows; });
async function returnable(x: Ctx, id: string) {
  const i = await x.db.invoice.findUnique({ where: { id } }); if (!i || i.status === "cancelled") throw notFound(); const old = await x.db.salesReturn.findMany({ where: { invoiceId: i.id } }), back = old.flatMap((r) => r.lines as unknown as SaleLine[]);
  return { i, old, rows: [...Map.groupBy(i.lines as unknown as SaleLine[], sameKey)].map(([k, g]) => ({ ...g[0]!, qtyM: g.reduce((s, l) => s + l.qtyM, 0), leftM: g.reduce((s, l) => s + l.qtyM, 0) - back.filter((l) => sameKey(l) === k).reduce((s, l) => s + l.qtyM, 0) })) };
}
/** ফেরতের টাকা বিলের নিট দামে (ছাড় ও VAT অনুপাতে)। মোট ফেরতের টাকা থেকে আগেরটি বাদ, তাই কয়েক দফায়ও বিলের বেশি হয় না। */
route("post", "/api/returns", { perm: "sales.write", feature: "costing", body: z.object({ id: zId, invoiceId: zId, date: zDate, lines: z.array(z.object({ productId: zId, size: z.string().max(20).nullish(), color: z.string().max(40).nullish(), qtyM: zQty.min(1), goodM: zQty })).min(1, "কত পিস ফেরত এসেছে লিখুন।"), reason: z.string().trim().max(200).nullish() }) }, async (x) => {
  const b = x.body; if (await x.db.salesReturn.count({ where: { id: b.id } })) return { again: true }; await x.db.$queryRaw`SELECT 1 FROM "Invoice" WHERE "id" = ${b.invoiceId}::uuid AND "factoryId" = current_factory() FOR UPDATE`;
  const { i, old, rows } = await returnable(x, b.invoiceId); await notFuture(x, b.date); if (b.date < i.date) throw bad("ফেরতের তারিখ বিলের আগে হতে পারে না।", "The return is before the bill.");
  const lines = b.lines.map((l) => { const r = rows.find((v) => sameKey(v) === sameKey(l)); if (!r || l.qtyM > r.leftM) throw bad("বিলে যত গেছে তার বেশি ফেরত লেখা যাবে না।", "More than was billed.", "OVER_RETURN"); if (l.goodM > l.qtyM) throw bad("ভালো পিস ফেরতের মোটের বেশি হতে পারে না।", "Good pieces are more than returned."); return { ...r, qtyM: l.qtyM, goodM: l.goodM }; });
  const upto = [...old.flatMap((r) => r.lines as unknown as SaleLine[]), ...lines].reduce((s, l) => s + lineSum(l), 0), sub = Number(i.subtotal), part = (v: bigint, done: number) => mulDiv(Number(v), Math.min(upto, sub), sub) - done;
  const amount = part(i.total, old.reduce((s, r) => s + Number(r.amount), 0)), vat = part(i.vat, old.reduce((s, r) => s + Number(r.vat), 0)), no = await nextNo(x.db, "return");
  await x.db.salesReturn.create({ data: { id: b.id, no, invoiceId: i.id, partyId: i.partyId, date: b.date, lines: lines as any, amount, vat, reason: b.reason } as any });
  // ভালো মাল আগের লটেই ফেরে, তাই খরচও ফেরে; নষ্ট মালের খরচ বিক্রির খরচেই থেকে যায়
  const sent = i.deliveryId ? await x.db.finishedMove.findMany({ where: { refId: i.deliveryId, kind: "delivery" }, orderBy: { createdAt: "desc" } }) : [];
  for (const l of lines) { let q = l.goodM; const mine = sent.filter((m) => sameKey(m) === sameKey(l)); for (const m of mine) { if (!q) break; const t = Math.min(q, -Number(m.qtyM)); q -= t; await x.db.finishedMove.create({ data: { productId: l.productId, size: l.size, color: l.color, lotId: m.lotId, date: b.date, qtyM: t, kind: "return", refId: b.id, by: x.me.memberId } as any }); } if (q) await x.db.finishedMove.create({ data: { productId: l.productId, size: l.size, color: l.color, date: b.date, qtyM: q, kind: "return", refId: b.id, by: x.me.memberId } as any }); }
  await post(x.db, x.me.memberId, [{ book: "party", subjectId: i.partyId, date: b.date, amount: -amount, kind: "sale_return", refType: "SalesReturn", refId: b.id, note: `বিল ${i.no} থেকে ফেরত` }]);
  await x.audit("create", "SalesReturn", b.id, null, { no, amount, bill: i.no }); return { no, amount };
});

/** ---------- বকেয়া ও এজিং ---------- */
export const AGES = [["d30", 0, 30], ["d60", 31, 60], ["d90", 61, 90], ["older", 91, 1e9]] as const;
export async function ageing(x: Pick<Ctx, "db"> & { today: string }) {
  const open = await openBills(x), parties = await x.db.party.findMany({ orderBy: { name: "asc" } });
  return parties.map((p) => { const o = open.get(p.id), age = Object.fromEntries(AGES.map(([k, a, b]) => [k, (o?.bills ?? []).filter((v) => { const d = Math.max(0, daysBetween(v.date, x.today)); return v.left && d >= a && d <= b; }).reduce((s, v) => s + v.left, 0)])) as Record<(typeof AGES)[number][0], number>; return { id: p.id, name: p.name, kind: p.kind, phone: open_(p.phoneEnc), creditLimit: p.creditLimit === null ? null : Number(p.creditLimit), balance: o?.balance ?? 0, ...age, other: o?.other ?? 0, late: (o?.bills ?? []).filter((v) => v.left && v.dueDate && v.dueDate < x.today).reduce((s, v) => s + v.left, 0) }; });
}
const open_ = open;
route("get", "/api/dues", { perm: "sales.read" }, async (x) => (await ageing(x)).filter((r) => r.balance !== 0));

/** ---------- ছাপা ---------- */
export async function billDoc(x: Pick<Ctx, "db" | "me">, kind: "invoice" | "delivery", id: string): Promise<Bill> {
  const inv = kind === "invoice" ? await x.db.invoice.findUnique({ where: { id } }) : null, del = kind === "delivery" ? await x.db.delivery.findUnique({ where: { id } }) : null, d = inv ?? del; if (!d) throw notFound();
  const p = await x.db.party.findUniqueOrThrow({ where: { id: d.partyId } }), o = d.orderId ? await x.db.order.findUnique({ where: { id: d.orderId } }) : null, ch = inv?.deliveryId ? await x.db.delivery.findUnique({ where: { id: inv.deliveryId } }) : null;
  return { kind, factory: await letterhead(x), no: d.no, date: d.date, party: { name: p.name, address: p.address, phone: open(p.phoneEnc) }, order: o?.code ?? null, challan: ch?.no ?? null, lines: d.lines as unknown as SaleLine[], cancelled: d.status === "cancelled", vehicle: del?.vehicle ?? null, note: del?.note ?? null, ...(inv ? { subtotal: Number(inv.subtotal), discount: Number(inv.discount), vat: Number(inv.vat), vatBp: inv.vatBp, total: Number(inv.total), dueDate: inv.dueDate, balance: await balance(x.db, "party", p.id) } : {}) };
}
for (const kind of ["invoice", "delivery"] as const) route("get", kind === "invoice" ? "/api/invoices/:id/file" : "/api/deliveries/:id/file", { perm: "sales.read", q: zPaper }, async (x) => { const d = await billDoc(x, kind, x.p.id!); return new After(() => printFile(billHtml(d, x.q.size), x.q.size, x.q.as, kind)); });
