import { z } from "zod";
import { bomNeed, daysBetween, formatQty, issueValue, mulDiv } from "@k/core";
import { bad, conflict, Fail, notFound, route, zDate, zId, zMoney, zQty, type Ctx } from "../lib/http.ts";
import { openPeriod, post } from "../lib/ledger.ts";
import { partyMoney, undoLedger } from "../lib/money.ts";
import { notify } from "../lib/notify.ts";
import { bomFor, held, inWarehouse, linesOf, lockMaterials, lotMaterials, outWith, returnValue, takeOut } from "../lib/stock.ts";
import { stockNow } from "./overview.ts";

const name = z.string().trim().min(1, "নাম লিখুন।").max(120), zPos = zQty.min(1, "পরিমাণ লিখুন।");
const hide = <T extends { value?: unknown }>(x: Ctx, r: T) => { if (x.can("stock.price")) return r; const { value: _v, ...rest } = r; return rest; };
const past = async (x: Ctx, date: string) => { if (date > x.today) throw bad("সামনের তারিখে মাল লেখা যায় না।", "The date is in the future."); await openPeriod(x, date); };

/** ---------- গুদাম ও মাল ---------- */
route("get", "/api/warehouses", { perm: ["stock.read", "stock.request"] }, (x) => x.db.warehouse.findMany({ where: { active: true }, orderBy: { createdAt: "asc" } }));
const zWh = z.object({ name, unitId: zId.nullish(), active: z.boolean().default(true) });
route("post", "/api/warehouses", { perm: "stock.write", feature: "production", body: zWh }, async (x) => { const r = await x.db.warehouse.create({ data: x.body as any }); await x.audit("create", "Warehouse", r.id, null, x.body); return r; });
route("put", "/api/warehouses/:id", { perm: "stock.write", feature: "production", body: zWh.partial() }, async (x) => {
  if (x.body.active === false) { const g = await x.db.stockMove.groupBy({ by: ["materialId"], where: { warehouseId: x.p.id! }, _sum: { qtyM: true } }) as any[]; if (g.some((r) => Number(r._sum.qtyM) !== 0)) throw conflict("এই গুদামে এখনো মাল আছে। আগে অন্য গুদামে সরান।", "This store still has stock. Move it first."); }
  const r = await x.db.warehouse.update({ where: { id: x.p.id! }, data: x.body }); await x.audit("update", "Warehouse", r.id, null, x.body); return r;
});
/** conversions: ১ রোল = perM/1000 গজ। সব হিসাব মূল এককে, রূপান্তর শুধু লেখার সুবিধা। */
const zMaterial = z.object({ name, unit: z.string().trim().min(1, "একক লিখুন।").max(20), lowM: zQty.default(0), perishable: z.boolean().default(false), conversions: z.array(z.object({ unit: z.string().trim().min(1).max(20), perM: zPos })).max(6).default([]), active: z.boolean().default(true) });
route("get", "/api/materials", { perm: ["stock.read", "stock.request"] }, (x) => x.db.material.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, unit: true, conversions: true, perishable: true, lowM: true, active: true } }));
route("post", "/api/materials", { perm: "stock.write", feature: "production", body: zMaterial }, async (x) => {
  if (await x.db.material.count({ where: { name: x.body.name, active: true } })) throw conflict("এই নামে মাল আগেই আছে।", "This material already exists.");
  const r = await x.db.material.create({ data: x.body as any }); await x.audit("create", "Material", r.id, null, x.body); return r;
});
route("put", "/api/materials/:id", { perm: "stock.write", feature: "production", body: zMaterial.partial() }, async (x) => {
  const old = await x.db.material.findUnique({ where: { id: x.p.id! } }); if (!old) throw notFound();
  if (x.body.unit && x.body.unit !== old.unit && (await x.db.stockMove.count({ where: { materialId: old.id } }))) throw conflict("এই মালের হিসাব শুরু হয়ে গেছে, তাই একক বদলানো যাবে না। নতুন নামে মাল যোগ করুন।", "The unit cannot change once stock has moved.");
  const r = await x.db.material.update({ where: { id: old.id }, data: x.body as any }); await x.audit("update", "Material", r.id, old, x.body); return r;
});

route("get", "/api/stock", { perm: "stock.read" }, async (x) => {
  const [materials, g, wh, parties] = await Promise.all([x.db.material.findMany({ where: { active: true }, orderBy: { name: "asc" } }), x.db.stockMove.groupBy({ by: ["materialId", "warehouseId", "owned", "batch", "expiry"], _sum: { qtyM: true, value: true } }) as any, x.db.warehouse.findMany(), x.db.stockMove.groupBy({ by: ["materialId", "partyId"], where: { owned: false }, _sum: { qtyM: true } }) as any]);
  const wn = new Map(wh.map((w) => [w.id, w.name])), pn = new Map((await x.db.party.findMany({ select: { id: true, name: true } })).map((p) => [p.id, p.name])), rows = g as any[];
  return materials.map((m) => {
    const own = rows.filter((r) => r.materialId === m.id && r.owned), sum = (a: any[], k: string) => a.reduce((s, r) => s + Number(r._sum[k] ?? 0), 0), qtyM = sum(own, "qtyM"), value = sum(own, "value");
    const theirs = sum(rows.filter((r) => r.materialId === m.id && !r.owned), "qtyM");
    return hide(x, { id: m.id, name: m.name, unit: m.unit, conversions: m.conversions, perishable: m.perishable, lowM: m.lowM, low: Number(m.lowM) > 0 && qtyM <= Number(m.lowM), qtyM, value, ...(x.can("stock.price") ? { avg: qtyM > 0 ? mulDiv(value, 1000, qtyM) : null } : {}),
      warehouses: [...Map.groupBy(own, (r) => r.warehouseId as string)].map(([id, a]) => ({ id, name: wn.get(id), qtyM: sum(a, "qtyM") })).filter((w) => w.qtyM),
      batches: own.filter((r) => (r.batch || r.expiry) && Number(r._sum.qtyM) > 0).map((r) => ({ batch: r.batch, expiry: r.expiry, warehouse: wn.get(r.warehouseId), qtyM: Number(r._sum.qtyM), daysLeft: r.expiry ? daysBetween(x.today, r.expiry) : null })).sort((a, b) => ((a.expiry ?? "9") < (b.expiry ?? "9") ? -1 : 1)),
      theirsM: theirs, theirs: (parties as any[]).filter((r) => r.materialId === m.id && Number(r._sum.qtyM)).map((r) => ({ party: pn.get(r.partyId), qtyM: Number(r._sum.qtyM) })) });
  });
});
const KINDS = ["purchase", "opening", "party_in", "party_back", "issue", "return", "sub_out", "sub_back", "transfer", "count", "waste", "scrap", "price", "issue_price", "undo", "undo_issue"] as const;
route("get", "/api/stock/moves", { perm: "stock.read", q: z.object({ materialId: zId.optional(), lotId: zId.optional(), workerId: zId.optional(), kind: z.enum(KINDS).optional(), from: zDate.optional(), to: zDate.optional() }) }, async (x) => {
  const { from, to, ...w } = x.q, rows = await x.db.stockMove.findMany({ where: { ...w, ...(from || to ? { date: { gte: from, lte: to } } : {}) }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 400 });
  const ids = (k: "lotId" | "workerId" | "partyId") => [...new Set(rows.map((r) => r[k]).filter(Boolean))] as string[];
  const [mats, wh, lots, workers, parties, undone] = await Promise.all([x.db.material.findMany({ select: { id: true, name: true, unit: true } }), x.db.warehouse.findMany({ select: { id: true, name: true } }), x.db.lot.findMany({ where: { id: { in: ids("lotId") } }, select: { id: true, code: true } }), x.db.worker.findMany({ where: { id: { in: ids("workerId") } }, select: { id: true, name: true } }), x.db.party.findMany({ where: { id: { in: ids("partyId") } }, select: { id: true, name: true } }), x.db.stockMove.findMany({ where: { correctsId: { in: rows.map((r) => r.id) } }, select: { correctsId: true } })]);
  const of = (l: any[], id: string | null) => l.find((v) => v.id === id), un = new Set(undone.map((u) => u.correctsId));
  return rows.map((r) => hide(x, { ...r, qtyM: Number(r.qtyM), value: Number(r.value), material: of(mats, r.materialId)?.name, unit: of(mats, r.materialId)?.unit, warehouse: of(wh, r.warehouseId)?.name, lot: of(lots, r.lotId)?.code, worker: of(workers, r.workerId)?.name, party: of(parties, r.partyId)?.name, undone: un.has(r.id) }));
});

/** ---------- কেনা ও আসা ---------- */
const zIn = z.object({ materialId: zId, qtyM: zPos, value: zMoney.nullish(), batch: z.string().trim().max(40).nullish(), expiry: zDate.nullish() });
route("post", "/api/stock/purchase", { perm: "stock.write", feature: "production", body: z.object({ id: zId, kind: z.enum(["purchase", "opening"]).default("purchase"), partyId: zId.nullish(), warehouseId: zId, date: zDate, lines: z.array(zIn).min(1, "কোন মাল এল লিখুন।").max(60), paid: zMoney.default(0), accountId: zId.nullish(), note: z.string().max(200).nullish(), confirm: z.boolean().default(false) }) }, async (x) => {
  const b = x.body, price = x.can("stock.price");
  await past(x, b.date);
  if (await x.db.stockMove.count({ where: { refId: b.id } })) return { id: b.id, again: true };
  await lockMaterials(x.db, b.lines.map((l) => l.materialId));
  const mats = new Map((await x.db.material.findMany({ where: { id: { in: b.lines.map((l) => l.materialId) } } })).map((m) => [m.id, m]));
  for (const l of b.lines) {
    const m = mats.get(l.materialId); if (!m) throw notFound();
    if (m.perishable && !l.expiry) throw bad(`${m.name}: মেয়াদ শেষের তারিখ লিখুন।`, "Enter the expiry date.");
    if (l.expiry && l.expiry < b.date) throw bad(`${m.name}: এর মেয়াদ আগেই শেষ। তারিখ দেখুন।`, "This has already expired.");
    if (price && l.value == null) throw bad(`${m.name}: কত টাকার মাল লিখুন।`, "Enter the price.");
  }
  // দামের অস্বাভাবিক লাফ ধরা পড়ে সেভের আগে
  if (price && !b.confirm) for (const l of b.lines) { const h = await held(x.db, l.materialId), m = mats.get(l.materialId)!; if (h.qtyM > 0 && h.value > 0 && l.value) { const was = mulDiv(h.value, l.qtyM, h.qtyM); if (l.value > was * 2 || l.value * 2 < was) throw new Fail(409, "CONFIRM", `${m.name}: দাম আগের গড়ের চেয়ে অনেক আলাদা। পরিমাণ ও টাকা আবার দেখুন।`, `${m.name}: the price is very different from the average.`, { confirm: ["price"] }); } }
  await x.db.stockMove.createMany({ data: b.lines.map((l) => ({ materialId: l.materialId, warehouseId: b.warehouseId, date: b.date, kind: b.kind, qtyM: l.qtyM, value: price ? (l.value ?? 0) : 0, partyId: b.partyId, batch: l.batch || null, expiry: l.expiry, refId: b.id, reason: b.note, flags: price ? [] : ["no_price"], by: x.me.memberId })) as any });
  const total = price ? b.lines.reduce((s, l) => s + (l.value ?? 0), 0) : 0;
  if (b.kind === "purchase") {
    if (b.partyId && total) await post(x.db, x.me.memberId, [{ book: "party", subjectId: b.partyId, date: b.date, amount: -total, kind: "purchase", refType: "Purchase", refId: b.id, note: b.note }]);
    if (price && !b.partyId && b.paid !== total) throw bad("কার কাছ থেকে কেনা তা না লিখলে পুরো টাকা নগদে দেওয়া ধরতে হবে।", "Without a supplier the full amount must be paid now.");
    if (b.paid) {
      if (!price) x.need("stock.price");
      if (b.partyId) await partyMoney(x, { partyId: b.partyId, dir: "out", amount: b.paid, accountId: b.accountId, date: b.date, kind: "paid", refType: "Purchase", refId: b.id, note: b.note });
      else await post(x.db, x.me.memberId, [{ book: "cash", subjectId: b.accountId ?? (await x.db.account.findFirstOrThrow({ where: { kind: "cash", active: true }, orderBy: { createdAt: "asc" } })).id, date: b.date, amount: -b.paid, kind: "purchase", refType: "Purchase", refId: b.id, note: b.note }]);
    }
  }
  await x.audit("create", "Purchase", b.id, null, { date: b.date, partyId: b.partyId, lines: b.lines, paid: b.paid });
  if (!price) await notify(x, ["owner", "accountant"], "stock", "মালের দাম বসান", `${b.lines.length}টি মাল গুদামে উঠেছে, দাম লেখা হয়নি।`, "/materials?tab=price");
  return { id: b.id, total };
});
/** স্টোরকিপার দাম দেখে না, তাই দাম ছাড়াই মাল তোলে; দাম পরে বসে */
route("get", "/api/stock/unpriced", { perm: "stock.price" }, async (x) => {
  const rows = await x.db.$queryRaw<any[]>`SELECT s."id", s."date", s."qtyM"::float8 AS "qtyM", s."batch", m."name", m."unit", p."name" AS party FROM "StockMove" s JOIN "Material" m ON m."id" = s."materialId" LEFT JOIN "Party" p ON p."id" = s."partyId"
    WHERE s."factoryId" = current_factory() AND s."flags" @> '["no_price"]' AND NOT EXISTS (SELECT 1 FROM "StockMove" c WHERE c."factoryId" = current_factory() AND c."correctsId" = s."id") ORDER BY s."date"`;
  return rows;
});
route("post", "/api/stock/moves/:id/price", { perm: "stock.price", feature: "production", body: z.object({ value: zMoney.min(1, "টাকার অঙ্ক লিখুন।"), partyId: zId.nullish() }) }, async (x) => {
  const m = await x.db.stockMove.findUnique({ where: { id: x.p.id! } });
  if (!m || !(m.flags as string[]).includes("no_price")) throw notFound();
  if (x.me.role === "manager") x.need("sales.write");
  await lockMaterials(x.db, [m.materialId]);
  if (await x.db.stockMove.count({ where: { correctsId: m.id } })) throw conflict("এই মালের দাম আগেই বসানো হয়েছে।", "Already priced.");
  await past(x, x.today);
  // যেটুকু এর মধ্যে লটে চলে গেছে তার দাম সেই লটেই যায়, স্টকে নয়
  const now = await held(x.db, m.materialId), gone = Math.max(0, Number(m.qtyM) - Math.max(0, now.qtyM)), goneValue = gone ? mulDiv(x.body.value, gone, Number(m.qtyM)) : 0;
  const base = { materialId: m.materialId, warehouseId: m.warehouseId, date: x.today, qtyM: 0, refId: m.refId, by: x.me.memberId };
  await x.db.stockMove.create({ data: { ...base, kind: "price", value: x.body.value, correctsId: m.id, partyId: m.partyId } as any });
  if (goneValue) {
    let left = gone, spent = 0;
    for (const o of await x.db.stockMove.findMany({ where: { materialId: m.materialId, owned: true, qtyM: { lt: 0 }, createdAt: { gte: m.createdAt } }, orderBy: { createdAt: "asc" } })) {
      if (!left) break; const q = Math.min(left, -Number(o.qtyM)), v = left === q ? goneValue - spent : mulDiv(goneValue, q, gone);
      await x.db.stockMove.create({ data: { ...base, kind: ["issue", "sub_out"].includes(o.kind) ? "issue_price" : "price", value: -v, lotId: o.lotId, workerId: o.workerId } as any }); left -= q; spent += v;
    }
  }
  const partyId = x.body.partyId ?? m.partyId;
  if (partyId) await post(x.db, x.me.memberId, [{ book: "party", subjectId: partyId, date: x.today, amount: -x.body.value, kind: "purchase", refType: "Purchase", refId: m.refId }]);
  else await post(x.db, x.me.memberId, [{ book: "cash", subjectId: (await x.db.account.findFirstOrThrow({ where: { kind: "cash", active: true }, orderBy: { createdAt: "asc" } })).id, date: x.today, amount: -x.body.value, kind: "purchase", refType: "Purchase", refId: m.refId }]);
  await x.audit("price", "StockMove", m.id, null, x.body);
});
/** ক্রেতার দেওয়া মাল (job work): আলাদা স্টক, দাম শূন্য, নিজের খরচে নয় */
route("post", "/api/stock/party-in", { perm: "stock.write", feature: "production", body: z.object({ id: zId, partyId: zId, warehouseId: zId, date: zDate, back: z.boolean().default(false), lines: z.array(z.object({ materialId: zId, qtyM: zPos })).min(1).max(60) }) }, async (x) => {
  const b = x.body; await past(x, b.date);
  if (await x.db.stockMove.count({ where: { refId: b.id } })) return { id: b.id, again: true };
  for (const l of b.lines) if (b.back) await takeOut(x, { ...l, warehouseId: b.warehouseId, date: b.date, kind: "party_back", owned: false, partyId: b.partyId, refId: b.id });
  else await x.db.stockMove.create({ data: { ...l, warehouseId: b.warehouseId, date: b.date, kind: "party_in", owned: false, partyId: b.partyId, refId: b.id, by: x.me.memberId } as any });
  await x.audit(b.back ? "party_back" : "party_in", "Stock", b.id, null, b);
});

/** ---------- দেওয়া, ফেরত, গোনা ---------- */
route("post", "/api/stock/issue", { perm: "stock.write", feature: "production", body: z.object({ id: zId, date: zDate, warehouseId: zId, lotId: zId.nullish(), workerId: zId.nullish(), owned: z.boolean().default(true), lines: z.array(z.object({ materialId: zId, qtyM: zPos })).min(1, "কোন মাল দেবেন লিখুন।").max(60), requestIds: z.array(zId).default([]), reason: z.string().max(200).nullish(), confirm: z.boolean().default(false) }) }, async (x) => {
  const b = x.body; await past(x, b.date);
  if (!b.lotId && !b.workerId) throw bad("কোন লটে বা কোন কারিগরকে দেবেন বাছুন।", "Choose a lot or a worker.");
  if (await x.db.stockMove.count({ where: { refId: b.id } })) return { id: b.id, again: true };
  const lot = b.lotId ? await x.db.lot.findUnique({ where: { id: b.lotId } }) : null;
  if (b.lotId && !lot) throw notFound();
  if (lot && ["done", "cancelled"].includes(lot.status)) throw conflict("এই লট শেষ। চালু লটে মাল দিন।", "This lot is finished.");
  const norm = lot ? await lotMaterials(x.db, lot) : [], over: string[] = [];
  for (const l of b.lines) { const n = norm.find((v) => v.materialId === l.materialId); if (n && n.limitM !== null && n.usedM + l.qtyM > n.limitM) over.push(`${n.name}: নিয়মে ${formatQty(n.limitM)} ${n.unit}, দেওয়া হবে ${formatQty(n.usedM + l.qtyM)}`); }
  if (over.length && !b.confirm) throw new Fail(409, "CONFIRM", `নিয়মের চেয়ে বেশি মাল যাচ্ছে। ${over.join("; ")}।`, "More than the recipe allows.", { confirm: ["over_norm"] });
  let value = 0; const flags = over.length ? ["over_norm"] : [];
  for (const l of b.lines) value += (await takeOut(x, { ...l, warehouseId: b.warehouseId, date: b.date, kind: "issue", owned: b.owned, lotId: b.lotId, workerId: b.workerId, refId: b.id, reason: b.reason, flags, allowOver: b.confirm && x.me.role === "owner" })).value;
  if (b.requestIds.length) await x.db.stockRequest.updateMany({ where: { id: { in: b.requestIds }, status: "asked" }, data: { status: "given" } });
  await x.audit("issue", "Stock", b.id, null, { lotId: b.lotId, workerId: b.workerId, lines: b.lines, flags });
  return { id: b.id, ...(x.can("stock.price") ? { value } : {}) };
});
route("post", "/api/stock/return", { perm: "stock.write", feature: "production", body: z.object({ id: zId, date: zDate, warehouseId: zId, lotId: zId.nullish(), workerId: zId.nullish(), owned: z.boolean().default(true), lines: z.array(z.object({ materialId: zId, qtyM: zPos })).min(1).max(60), reason: z.string().max(200).nullish() }) }, async (x) => {
  const b = x.body; await past(x, b.date);
  if (!b.lotId && !b.workerId) throw bad("কোন লট বা কারিগর থেকে ফেরত এল বাছুন।", "Choose a lot or a worker.");
  if (await x.db.stockMove.count({ where: { refId: b.id } })) return { id: b.id, again: true };
  await lockMaterials(x.db, b.lines.map((l) => l.materialId));
  for (const l of b.lines) {
    const out = await outWith(x.db, { materialId: l.materialId, owned: b.owned, ...(b.lotId ? { lotId: b.lotId } : {}), ...(b.workerId ? { workerId: b.workerId } : {}) });
    if (l.qtyM > out.qtyM) throw bad(`যত দেওয়া হয়েছে তার চেয়ে বেশি ফেরত লেখা যাবে না। বাকি আছে ${formatQty(Math.max(0, out.qtyM))}।`, "More than what was given.", "OVER_RETURN");
    await x.db.stockMove.create({ data: { materialId: l.materialId, warehouseId: b.warehouseId, date: b.date, kind: "return", qtyM: l.qtyM, value: b.owned ? returnValue(out, l.qtyM) : 0, owned: b.owned, lotId: b.lotId, workerId: b.workerId, refId: b.id, reason: b.reason, by: x.me.memberId } as any });
  }
  await x.audit("return", "Stock", b.id, null, b);
  return { id: b.id };
});
route("post", "/api/stock/transfer", { perm: "stock.write", feature: "production", body: z.object({ id: zId, date: zDate, from: zId, to: zId, lines: z.array(z.object({ materialId: zId, qtyM: zPos })).min(1).max(60) }) }, async (x) => {
  const b = x.body; await past(x, b.date);
  if (b.from === b.to) throw bad("দুটি আলাদা গুদাম বাছুন।", "Choose two different stores.");
  if (await x.db.stockMove.count({ where: { refId: b.id } })) return { id: b.id, again: true };
  for (const l of b.lines) { const { ids } = await takeOut(x, { ...l, warehouseId: b.from, date: b.date, kind: "transfer", refId: b.id, noValue: true });
    for (const m of await x.db.stockMove.findMany({ where: { id: { in: ids } } })) await x.db.stockMove.create({ data: { materialId: m.materialId, warehouseId: b.to, date: b.date, kind: "transfer", qtyM: -Number(m.qtyM), batch: m.batch, expiry: m.expiry, refId: b.id, by: x.me.memberId } as any }); }
  await x.audit("transfer", "Stock", b.id, null, b);
});
/** হাতে গুনে মেলানো: পার্থক্য হলে কারণ লাগবে */
route("post", "/api/stock/count", { perm: "stock.write", feature: "production", body: z.object({ id: zId, date: zDate, warehouseId: zId, lines: z.array(z.object({ materialId: zId, countedM: zQty, reason: z.string().trim().max(200).nullish() })).min(1).max(300) }) }, async (x) => {
  const b = x.body; await past(x, b.date);
  if (await x.db.stockMove.count({ where: { refId: b.id } })) return { id: b.id, again: true };
  await lockMaterials(x.db, b.lines.map((l) => l.materialId)); const out = [];
  for (const l of b.lines) {
    const have = await inWarehouse(x.db, l.materialId, b.warehouseId), diff = l.countedM - have; if (!diff) continue;
    const m = await x.db.material.findUnique({ where: { id: l.materialId } }); if (!m) throw notFound();
    if (!l.reason) throw bad(`${m.name}: খাতায় ${formatQty(have)}, গোনায় ${formatQty(l.countedM)} ${m.unit}। পার্থক্যের কারণ লিখুন।`, `${m.name}: write the reason for the difference.`, "REASON");
    if (diff < 0) await takeOut(x, { materialId: m.id, warehouseId: b.warehouseId, qtyM: -diff, date: b.date, kind: "count", refId: b.id, reason: l.reason });
    else { const h = await held(x.db, m.id); await x.db.stockMove.create({ data: { materialId: m.id, warehouseId: b.warehouseId, date: b.date, kind: "count", qtyM: diff, value: h.qtyM > 0 ? mulDiv(h.value, diff, h.qtyM) : 0, refId: b.id, reason: l.reason, by: x.me.memberId } as any }); }
    out.push({ materialId: m.id, name: m.name, diffM: diff });
  }
  await x.audit("count", "Stock", b.id, null, { warehouseId: b.warehouseId, out });
  return { id: b.id, changed: out };
});
/** নষ্ট মাল, এবং ঝুট বা ভাঙারি বিক্রি। বিক্রির টাকা ক্যাশে বা ক্রেতার বাকিতে। */
route("post", "/api/stock/waste", { perm: "stock.write", feature: "production", body: z.object({ id: zId, date: zDate, warehouseId: zId, materialId: zId, qtyM: zPos, reason: z.string().trim().min(1, "কারণ লিখুন।").max(200) }) }, async (x) => {
  const b = x.body; await past(x, b.date); if (await x.db.stockMove.count({ where: { refId: b.id } })) return { again: true };
  await takeOut(x, { ...b, kind: "waste", refId: b.id }); await x.audit("waste", "Stock", b.id, null, b);
});
route("post", "/api/stock/scrap", { perm: "sales.write", feature: "production", body: z.object({ id: zId, date: zDate, what: z.string().trim().min(1, "কী বিক্রি হলো লিখুন।").max(120), amount: zMoney.min(1, "টাকার অঙ্ক লিখুন।"), accountId: zId.nullish(), partyId: zId.nullish(), credit: z.boolean().default(false), materialId: zId.nullish(), warehouseId: zId.nullish(), qtyM: zQty.default(0) }) }, async (x) => {
  const b = x.body; await past(x, b.date); if (await x.db.ledgerEntry.count({ where: { refType: "Scrap", refId: b.id } })) return { again: true };
  if (b.credit && !b.partyId) throw bad("বাকিতে দিলে কাকে দিলেন বাছুন।", "Choose the buyer for a credit sale.");
  if (b.materialId && b.warehouseId && b.qtyM) await takeOut(x, { materialId: b.materialId, warehouseId: b.warehouseId, qtyM: b.qtyM, date: b.date, kind: "scrap", refId: b.id, reason: b.what, partyId: b.partyId });
  const r = { date: b.date, amount: b.amount, kind: "scrap", refType: "Scrap", refId: b.id, note: b.what };
  await post(x.db, x.me.memberId, [b.credit ? { ...r, book: "party", subjectId: b.partyId! } : { ...r, book: "cash", subjectId: b.accountId ?? (await x.db.account.findFirstOrThrow({ where: { kind: "cash", active: true }, orderBy: { createdAt: "asc" } })).id }]);
  await x.audit("scrap", "Stock", b.id, null, b);
});
route("get", "/api/stock/scrap", { perm: "sales.read" }, async (x) => (await x.db.ledgerEntry.findMany({ where: { refType: "Scrap" }, orderBy: { date: "desc" }, take: 100 })).map((r) => ({ id: r.id, refId: r.refId, date: r.date, what: r.note, amount: r.amount, credit: r.book === "party", corrects: !!r.correctsId })));
/** ভুল কাগজ বাতিল: মোছা হয় না, উল্টো লেখা হয় */
route("post", "/api/stock/docs/:id/undo", { perm: "stock.write", feature: "production", body: z.object({ reason: z.string().trim().min(1, "কারণ লিখুন।").max(200) }) }, async (x) => {
  if (!["owner", "manager"].includes(x.me.role)) x.need("rate.propose");
  const rows = await x.db.stockMove.findMany({ where: { refId: x.p.id! } });
  if (!rows.length) throw notFound();
  if (rows.some((r) => ["price", "issue_price"].includes(r.kind))) throw conflict("এই মালের দাম পরে বসানো হয়েছে। হাতে গোনা দিয়ে ঠিক করুন।", "Its price was set later. Use a stock count instead.");
  if (rows.some((r) => r.kind === "sub_out")) throw conflict("এটি বাইরের কাজের মাল। সেখান থেকে ফেরত লিখুন।", "This belongs to an outside job. Record a return there.");
  const done = new Set(rows.map((r) => r.correctsId).filter(Boolean)), todo = rows.filter((r) => !r.correctsId && !done.has(r.id));
  if (!todo.length) throw conflict("এটি আগেই বাতিল করা হয়েছে।", "Already undone.");
  await past(x, x.today); await lockMaterials(x.db, todo.map((r) => r.materialId));
  await x.db.stockMove.createMany({ data: todo.map((r) => ({ materialId: r.materialId, warehouseId: r.warehouseId, date: x.today, kind: ["issue", "return"].includes(r.kind) ? "undo_issue" : "undo", qtyM: -Number(r.qtyM), value: r.value ? -Number(r.value) : 0, owned: r.owned, lotId: r.lotId, workerId: r.workerId, partyId: r.partyId, batch: r.batch, expiry: r.expiry, refId: r.refId, correctsId: r.id, reason: x.body.reason, by: x.me.memberId })) as any });
  for (const r of todo) if (Number(r.qtyM) > 0 && (await inWarehouse(x.db, r.materialId, r.warehouseId, r.owned)) < 0) throw conflict("এই মালের কিছু অংশ খরচ হয়ে গেছে, তাই পুরোটা বাতিল করা যাবে না।", "Part of this stock is already used.", "USED");
  for (const t of ["Purchase", "Scrap"]) await undoLedger(x, t, x.p.id!, x.today, x.body.reason);
  await x.audit("undo", "Stock", x.p.id!, null, x.body);
});

/** ---------- মাল চাওয়া ও কেনার তালিকা ---------- */
route("get", "/api/stock/requests", { perm: ["stock.request", "stock.read"], q: z.object({ all: z.string().optional() }) }, async (x) => {
  const own = !x.can("stock.read"), list = await x.db.stockRequest.findMany({ where: { ...(x.q.all ? {} : { status: "asked" }), ...(own ? { by: x.me.memberId } : {}) }, orderBy: { createdAt: "desc" }, take: 200 });
  const mats = new Map((await x.db.material.findMany({ select: { id: true, name: true, unit: true } })).map((m) => [m.id, m])), lots = new Map((await x.db.lot.findMany({ where: { id: { in: list.map((l) => l.lotId).filter(Boolean) as string[] } }, select: { id: true, code: true } })).map((l) => [l.id, l.code]));
  return list.map((r) => ({ ...r, material: mats.get(r.materialId)?.name, unit: mats.get(r.materialId)?.unit, lot: r.lotId && lots.get(r.lotId) }));
});
route("post", "/api/stock/requests", { perm: "stock.request", feature: "production", body: z.object({ materialId: zId, lotId: zId.nullish(), qtyM: zPos }) }, async (x) => {
  const m = await x.db.material.findUnique({ where: { id: x.body.materialId } }); if (!m) throw notFound();
  const r = await x.db.stockRequest.create({ data: { ...x.body, by: x.me.memberId, byName: x.me.name } as any });
  await notify(x, ["storekeeper", "manager", "owner"], "stock", "মাল চেয়েছে", `${x.me.name}: ${m.name} ${formatQty(x.body.qtyM)} ${m.unit}`, "/materials?tab=asked"); return r;
});
route("post", "/api/stock/requests/:id/refuse", { perm: "stock.write", feature: "production" }, async (x) => { const r = await x.db.stockRequest.updateMany({ where: { id: x.p.id!, status: "asked" }, data: { status: "refused" } }); if (!r.count) throw notFound(); await x.audit("refuse", "StockRequest", x.p.id!); });
/** চালু অর্ডার ও লটে আরও কত মাল লাগবে, আর হাতে যা আছে তা বাদে কত কিনতে হবে */
export async function materialNeed(x: Ctx, orderId?: string) {
  const orders = await x.db.order.findMany({ where: orderId ? { id: orderId } : { status: { in: ["confirmed", "production", "part_delivered"] }, jobWork: false } }), oid = orders.map((o) => o.id);
  const lots = await x.db.lot.findMany({ where: { status: { in: ["created", "running", "paused", "done"] }, OR: [{ orderId: { in: oid } }, ...(orderId ? [] : [{ orderId: null, status: { in: ["created", "running", "paused"] } }])] } });
  const lines = await x.db.orderLine.findMany({ where: { orderId: { in: oid } } }), need = new Map<string, number>(), missing = new Set<string>(), add = (id: string, q: number) => need.set(id, (need.get(id) ?? 0) + q);
  for (const l of lots.filter((v) => v.status !== "done")) { const m = await lotMaterials(x.db, l); if (!l.bomVersionId) missing.add(l.productId); for (const r of m) if (r.limitM !== null) add(r.materialId, Math.max(0, r.limitM - r.usedM)); }
  for (const o of orders) for (const [k, g] of Map.groupBy(lines.filter((l) => l.orderId === o.id), (l) => l.productId + "|" + (l.size ?? ""))) {
    const [productId, size] = k.split("|") as [string, string], want = g.reduce((s, l) => s + Number(l.qtyM), 0), made = lots.filter((l) => l.orderId === o.id && l.productId === productId && (l.size ?? "") === size).reduce((s, l) => s + Number(l.qtyM), 0), left = want - made;
    if (left <= 0) continue; const b = await bomFor(x.db, productId, size || null); if (!b) { missing.add(productId); continue; } for (const l of linesOf(b)) add(l.materialId, bomNeed(l, left, b.wasteBp));
  }
  const now = await stockNow(x), mats = await x.db.material.findMany({ where: { id: { in: [...need.keys()] } }, orderBy: { name: "asc" } }), products = await x.db.product.findMany({ where: { id: { in: [...missing] } }, select: { id: true, name: true } });
  return { rows: mats.map((m) => { const q = need.get(m.id)!, h = now.get(m.id) ?? { qtyM: 0, value: 0 }, buyM = Math.max(0, q - Math.max(0, h.qtyM)); return { id: m.id, name: m.name, unit: m.unit, needM: q, haveM: h.qtyM, buyM, ...(x.can("stock.price") ? { cost: h.qtyM > 0 ? issueValue({ qtyM: h.qtyM, value: h.value }, buyM) : null } : {}) }; }).filter((r) => r.needM > 0), noRecipe: products };
}
route("get", "/api/stock/need", { perm: "stock.read", q: z.object({ orderId: zId.optional() }) }, (x) => materialNeed(x, x.q.orderId));

/** ---------- রেসিপি (BOM) ---------- */
const zBom = z.object({ productId: zId, size: z.string().max(20).nullish(), wasteBp: z.number().int().min(0).max(5000).default(0), note: z.string().max(300).nullish(), lines: z.array(z.object({ materialId: zId, qtyM: zPos, per: z.number().int().min(1).max(100_000).default(1) })).min(1, "অন্তত একটি মাল দিন।").max(60) });
route("get", "/api/bom", { perm: ["production.read"], q: z.object({ productId: zId }) }, async (x) => {
  const list = await x.db.bomVersion.findMany({ where: { productId: x.q.productId }, orderBy: [{ version: "desc" }] }), mats = new Map((await x.db.material.findMany()).map((m) => [m.id, m])), now = x.can("stock.price") ? await stockNow(x) : null;
  const lots = await x.db.lot.groupBy({ by: ["bomVersionId"], where: { productId: x.q.productId, status: { in: ["created", "running", "paused"] } }, _count: true }) as any[], seen = new Set<string>();
  return list.map((b) => { const k = b.size ?? "", latest = !seen.has(k); seen.add(k); return { ...b, latest, running: lots.find((l) => l.bomVersionId === b.id)?._count ?? 0, lines: linesOf(b).map((l) => { const m = mats.get(l.materialId), h = now?.get(l.materialId); return { ...l, name: m?.name, unit: m?.unit, ...(now ? { costPer1000: h && h.qtyM > 0 ? mulDiv(h.value, bomNeed(l, 1_000_000, b.wasteBp), h.qtyM) : null } : {}) }; }) }; });
});
route("post", "/api/bom", { perm: "production.write", feature: "production", body: zBom }, async (x) => {
  if (new Set(x.body.lines.map((l) => l.materialId)).size < x.body.lines.length) throw bad("একই মাল দুবার আছে। এক লাইনে লিখুন।", "The same material appears twice.");
  const p = await x.db.product.findUnique({ where: { id: x.body.productId } }); if (!p) throw notFound();
  const last = await x.db.bomVersion.aggregate({ where: { productId: p.id, size: x.body.size ?? null }, _max: { version: true } });
  const b = await x.db.bomVersion.create({ data: { ...x.body, size: x.body.size ?? null, version: (last._max.version ?? 0) + 1 } as any });
  await x.audit("create", "BomVersion", b.id, null, x.body); return b;
});
