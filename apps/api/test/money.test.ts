import { afterAll, describe, expect, it } from "vitest";
import { ago, db, factory, ok, qty, rate4, taka, today, uuid, type Factory } from "./kit.ts";
afterAll(() => db.close());
const party = async (f: Factory, kind = "buyer", over: object = {}) => (await ok(f.owner("POST", "/api/parties", { kind, name: "মেসার্স করিম", ...over }))).id as string;
const due = async (f: Factory, id: string) => (await ok(f.owner("GET", `/api/parties/${id}`))).balance as number;
const steps = async (f: Factory) => (await f.tx((tx) => tx.productStep.findMany({ where: { productId: f.product }, orderBy: { seq: "asc" } }))).map((s) => s.stepId);
/** এক ধাপের পণ্য, যাতে লটের খরচ হাতে মেলানো যায় */
async function oneStep(f: Factory) { const s = f.step("সেলাই"); await f.tx(async (tx) => { await tx.productStep.deleteMany({ where: { productId: f.product, stepId: { not: s } } }); }); if ((await steps(f)).join() !== s) throw new Error("ধাপ"); return s; }
const stock = async (f: Factory, over: object = {}) => ((await ok(f.owner("GET", "/api/finished"))) as any[]).find((r) => r.productId === f.product && Object.entries(over).every(([k, v]) => r[k] === v))?.qtyM ?? 0;
const open = (f: Factory, q: number, size: string | null = null) => ok(f.owner("POST", "/api/finished/adjust", { productId: f.product, size, kind: "opening", qtyM: qty(q), date: ago(5) }));
const send = (f: Factory, partyId: string, q: number, price: string, over: any = {}, who = f.owner) => who("POST", "/api/deliveries", { id: uuid(), partyId, date: ago(1), lines: [{ productId: f.product, qtyM: qty(q), price: taka(price) }], ...over });

describe("আসল খরচ", () => {
  it("T07 মাল ১২,০০০ + মজুরি ৪,০০০ + ওভারহেড ২,০০০; ১০০টির ৪টি বাতিল: ভালো পিসপ্রতি ১৮৭.৫০", async () => {
    const f = await factory(); await oneStep(f); const w = await f.worker("রহিম"); await f.rate("সেলাই", "41.6666");
    const wh = (await ok(f.owner("GET", "/api/warehouses")))[0].id, cloth = (await ok(f.owner("POST", "/api/materials", { name: "কাপড়", unit: "গজ" }))).id;
    await ok(f.owner("POST", "/api/stock/purchase", { id: uuid(), warehouseId: wh, date: today, lines: [{ materialId: cloth, qtyM: qty(100), value: taka("12000") }], paid: taka("12000"), confirm: true }));
    const lot = await ok(f.owner("POST", "/api/lots", { productId: f.product, qtyM: qty(100) }));
    await ok(f.owner("POST", "/api/stock/issue", { id: uuid(), date: today, warehouseId: wh, lotId: lot.id, lines: [{ materialId: cloth, qtyM: qty(100) }] }));
    await ok(f.work(w.id, "সেলাই", today, 96, { lotId: lot.id, rejectM: qty(4), rejectReason: "worker" })); await ok(f.owner("POST", "/api/expenses", { date: today, category: "rent", amount: taka("2000") }));
    const c = await ok(f.owner("GET", `/api/costing/${lot.id}`));
    expect(c.cost).toMatchObject({ material: taka("12000"), wage: 399999, overhead: taka("2000"), goodM: qty(96), estimated: true });
    expect(c.cost.perPiece).toBe(taka("187.50"));
    const r = await f.run(ago(6), today); await f.approve(r.id);
    const done = await ok(f.owner("GET", `/api/costing/${lot.id}`));
    expect(done.cost).toMatchObject({ wage: 399999, wageOpen: 0, perPiece: taka("187.50") });
    expect((await (await f.as("supervisor"))("GET", `/api/costing/${lot.id}`)).status).toBe(403);
    expect((await (await f.as("manager"))("GET", "/api/costing")).status).toBe(403);
  });
  it("T21 random: লটে যাওয়া + না যাওয়া মজুরি = মোট মজুরি = ledger; রিপোর্টের যোগফল মেলে", async () => {
    const f = await factory(), rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a)); await f.rate("কাটিং", "3.375"); await f.rate("সেলাই", "1.125");
    const team = await ok(f.owner("POST", "/api/teams", { name: "ক দল" })), lots = [await f.lot(100000), await f.lot(100000), await f.lot(100000)], ws = [];
    for (let i = 0; i < 4; i++) ws.push(await f.worker("পিস" + i)); const day = await f.worker("দৈনিক", { wageType: "daily", wage: { dailyRate: taka("533.33") } }), mix = await f.worker("মিশ্র", { wageType: "mixed", wage: { basic: taka("3001") } });
    const mates = [await f.worker("দল১", { teamId: team.id }), await f.worker("দল২", { teamId: team.id }), await f.worker("দল৩", { teamId: team.id })];
    for (let d = 1; d < 7; d++) {
      for (const w of [day, mix]) await ok(f.owner("POST", "/api/attendance", { date: ago(d), rows: [{ workerId: w.id, date: ago(d), status: "present" }] }));
      for (const w of ws) await ok(f.work(w.id, "কাটিং", ago(d), rnd(1, 300), d % 3 ? { lotId: lots[d % 3]!.id } : {}));
      if (d % 2) { await ok(f.work(day.id, "কাটিং", ago(d), 20, { lotId: lots[0]!.id, minutes: rnd(30, 300) })); await ok(f.work(mix.id, "কাটিং", ago(d), 33, { lotId: lots[1]!.id })); }
    }
    await ok(f.owner("POST", "/api/work", { id: uuid(), teamId: team.id, productId: f.product, stepId: f.step("কাটিং"), date: ago(2), goodM: qty(301), lotId: lots[2]!.id, confirm: true, members: mates.map((m) => ({ workerId: m.id, weight: 1000 })) }));
    await ok(f.owner("POST", "/api/expenses", { date: ago(1), category: "rent", amount: rnd(1000, 900000) }));
    const r = await f.run(ago(7), ago(1)); await f.approve(r.id);
    const { shares, ledger, slips } = await f.tx(async (tx) => ({ shares: await tx.labourShare.findMany(), ledger: await tx.ledgerEntry.findMany({ where: { book: "wage", kind: "slip" } }), slips: await tx.wageSlip.findMany() })), sum = (l: any[]) => l.reduce((s, v) => s + Number(v.amount), 0);
    expect(slips.length).toBeGreaterThan(6); expect(sum(shares)).toBe(sum(ledger));
    for (const s of slips) expect(sum(shares.filter((v) => v.workerId === s.workerId))).toBe(Number(s.gross) - Number(s.cuts));
    // দৈনিক শ্রমিকের মিনিটের বাইরের সময় হারায় না
    expect(sum(shares.filter((v) => v.workerId === day.id && !v.lotId))).toBeGreaterThan(0); expect(shares.filter((v) => mates.some((m) => m.id === v.workerId)).every((v) => v.lotId === lots[2]!.id)).toBe(true);
    const check = await ok(f.owner("GET", `/api/reports/check?from=${ago(20)}&to=${today}`)); expect(check.rows.every((v: any) => v.diff === 0)).toBe(true); expect(check.rows[0].report).toBe(sum(ledger));
    const list = await ok(f.owner("GET", "/api/reports")); for (const v of list) expect((await f.owner("GET", `/api/reports/${v.key}?from=${ago(30)}&to=${today}`)).status).toBe(200);
  });
  it("দাম হিসাব: লাভ খরচের ওপর ও দামের ওপর আলাদা; ক্রেতার কোটেশনে খরচ নেই", async () => {
    const f = await factory(), b = { material: taka("12000"), wage: taka("4000"), sub: 0, overhead: taka("2000"), other: 0, qtyM: qty(100) };
    expect(await ok(f.owner("POST", "/api/quotes/calc", { ...b, pct: 25, on: "cost" }))).toMatchObject({ price: taka("225"), profit: taka("4500") }); expect(await ok(f.owner("POST", "/api/quotes/calc", { ...b, pct: 25, on: "price" }))).toMatchObject({ price: taka("240"), profit: taka("6000") });
    expect((await f.owner("POST", "/api/quotes/calc", { ...b, pct: 100, on: "price" })).status).toBe(422);
    const { quoteDoc } = await import("../src/routes/costing.ts"), q = await ok(f.owner("POST", "/api/quotes", { ...b, partyName: "ক", date: today, product: "শার্ট", pct: 25, on: "cost" }));
    const doc = await f.tx((tx) => quoteDoc({ db: tx, me: { factoryId: f.id } } as any, q.id)); expect(Object.keys(doc)).not.toEqual(expect.arrayContaining(["cost"])); expect(JSON.stringify(doc)).not.toContain("material");
  });
});
describe("চালান, বিল ও বকেয়া", () => {
  it("আংশিক ডেলিভারি, ছাড় ভাগ, ধারাবাহিক নম্বর, বাতিল নম্বরও থাকে, বারবার পাঠালে একটিই", async () => {
    const f = await factory(), p = await party(f); await open(f, 100);
    const o = await ok(f.owner("POST", "/api/orders", { partyId: p, date: ago(3), lines: [{ productId: f.product, qtyM: qty(90), price: taka("100") }], discount: taka("90") })), id = uuid(), part = { orderId: o.id, id };
    const a = await ok(send(f, p, 30, "100", part)); expect(a).toMatchObject({ no: 1, invoiceNo: 1, full: false, total: taka("2970") }); expect((await ok(send(f, p, 30, "100", part))).again).toBe(true); expect(await stock(f)).toBe(qty(70));
    expect((await ok(f.owner("GET", `/api/orders/${o.id}`))).status).toBe("part_delivered");
    const b = await ok(send(f, p, 20, "100", { orderId: o.id })); expect(b.no).toBe(2);
    expect((await f.owner("POST", `/api/deliveries/${b.id}/cancel`, { reason: "ভুল" })).status).toBe(409);
    await ok(f.owner("POST", `/api/invoices/${b.invoiceId}/cancel`, { reason: "ভুল মাল" })); await ok(f.owner("POST", `/api/deliveries/${b.id}/cancel`, { reason: "ভুল মাল" })); await ok(f.owner("POST", `/api/deliveries/${b.id}/cancel`, { reason: "আবার" }));
    expect(await stock(f)).toBe(qty(70)); expect(await due(f, p)).toBe(taka("2970"));
    expect((await send(f, p, 61, "100", { orderId: o.id })).body.error.data.confirm).toEqual(["over_order"]);
    const c = await ok(send(f, p, 60, "100", { orderId: o.id })); expect(c).toMatchObject({ no: 3, full: true, total: taka("5940") }); expect(await due(f, p)).toBe(taka("8910"));
    const l = await ok(f.owner("GET", "/api/invoices")); expect(l.map((i: any) => [i.no, i.status])).toEqual([[3, "open"], [2, "cancelled"], [1, "open"]]);
    await ok(f.owner("POST", `/api/orders/${o.id}/move`, { to: "done" })); expect((await send(f, p, 1, "100", { orderId: o.id })).status).toBe(409);
    const acc = await f.as("accountant"); expect((await send(f, p, 999, "100", {}, acc)).body.error.code).toBe("OVER_STOCK"); expect((await (await f.as("storekeeper"))("GET", "/api/invoices")).status).toBe(403);
  });
  it("ফেরত: ছাড় ও VAT অনুপাতে, দফায় দফায় ফেরতেও বিলের ঠিক সমান; নষ্ট পিস স্টকে ওঠে না", async () => {
    const f = await factory(), p = await party(f); await open(f, 7); await ok(f.owner("PUT", "/api/settings", { wage: { vatOn: true, vatBp: 750 } }));
    const d = await ok(send(f, p, 7, "33.33", { discount: taka("3.31") })); expect(d.total).toBe(24725);
    const back = (q: number, good: number) => f.owner("POST", "/api/returns", { id: uuid(), invoiceId: d.invoiceId, date: today, lines: [{ productId: f.product, qtyM: qty(q), goodM: qty(good) }] });
    await ok(back(3, 2)); await ok(back(2, 2)); expect((await back(3, 0)).body.error.code).toBe("OVER_RETURN"); await ok(back(2, 0)); expect(await due(f, p)).toBe(0); expect(await stock(f)).toBe(qty(4));
  });
  it("বাকির সীমা, পুরোনো বিল আগে শোধ, এজিং = ledger", async () => {
    const f = await factory(), p = await party(f, "buyer", { creditLimit: taka("1500") }), acc = await f.as("accountant"); await open(f, 100);
    await ok(send(f, p, 10, "100", { date: ago(4) })); expect((await send(f, p, 10, "100", {}, acc)).body.error.code).toBe("CREDIT_LIMIT"); expect((await send(f, p, 10, "100")).body.error.data.confirm).toEqual(["credit_limit"]);
    await ok(send(f, p, 10, "100", { confirm: true })); await ok(f.owner("POST", `/api/parties/${p}/money`, { dir: "in", amount: taka("1200"), date: today }));
    const inv = await ok(f.owner("GET", "/api/invoices")); expect(inv.map((i: any) => i.left)).toEqual([taka("800"), 0]);
    const row = (await ok(f.owner("GET", "/api/dues")))[0]; expect(row).toMatchObject({ balance: taka("800"), d30: taka("800"), older: 0 }); expect(row.balance).toBe(await due(f, p));
  });
});
describe("ক্যাশ ও মাস বন্ধ", () => {
  it("চেক ভাঙানোর আগে খাতায় ওঠে না; সরানো টাকা আয় নয়; ক্যাশ মেলানো; উত্তোলন", async () => {
    const f = await factory(), p = await party(f), bank = (await ok(f.owner("POST", "/api/accounts", { name: "ইসলামী ব্যাংক", kind: "bank", opening: taka("5000"), date: ago(5) }))).id, cash = (await ok(f.owner("GET", "/api/accounts")))[0].id;
    const c = await ok(f.owner("POST", "/api/cheques", { direction: "in", partyId: p, no: "১২৩", bank: "সোনালী", date: ago(1), amount: taka("700"), accountId: bank })); expect(await due(f, p)).toBe(0);
    await ok(f.owner("POST", `/api/cheques/${c.id}/move`, { to: "cleared", date: today })); expect(await due(f, p)).toBe(-taka("700")); expect((await f.owner("POST", `/api/cheques/${c.id}/move`, { to: "bounced", date: today })).status).toBe(409);
    await ok(f.owner("POST", "/api/cash/transfer", { from: bank, to: cash, amount: taka("1000"), charge: taka("10"), date: today })); await ok(f.owner("POST", "/api/cash/owner", { dir: "out", amount: taka("200"), date: today }));
    const v = await ok(f.owner("GET", `/api/cash?from=${ago(3)}&to=${today}`)); expect(v).toMatchObject({ total: taka("5490"), in: taka("700"), out: taka("210"), opening: taka("5000"), closing: taka("5490") });
    expect((await f.owner("POST", "/api/cash/count", { date: today, counted: taka("790") })).body.error.code).toBe("NEED_NOTE"); expect(await ok(f.owner("POST", "/api/cash/count", { date: today, counted: taka("790"), note: "ভাংতি", adjust: true }))).toEqual({ diff: -taka("10"), expected: taka("800") });
    expect((await ok(f.owner("GET", `/api/cash/expected?date=${today}`))).expected).toBe(taka("790")); expect((await (await f.as("manager"))("GET", `/api/cash?from=${today}&to=${today}`)).status).toBe(403);
  });
  it("বন্ধ দিনে নতুন এন্ট্রি বা বাতিল নয়; শুধু মালিক কারণ লিখে খোলেন", async () => {
    const f = await factory(), p = await party(f), acc = await f.as("accountant"); await open(f, 10); const d = await ok(send(f, p, 1, "10", { date: ago(2) })), e = await ok(f.owner("POST", "/api/expenses", { date: ago(2), category: "tea", amount: 500 }));
    const z = await ok(acc("POST", "/api/periods/close", { kind: "day", period: ago(2) }));
    for (const r of [await f.owner("POST", "/api/expenses", { date: ago(2), category: "tea", amount: 500 }), await f.owner("POST", `/api/expenses/${e.id}/undo`, { reason: "ভুল" }), await send(f, p, 1, "10", { date: ago(2) }), await f.owner("POST", `/api/invoices/${d.invoiceId}/cancel`, { reason: "ভুল" }), await f.owner("POST", `/api/parties/${p}/money`, { dir: "in", amount: 100, date: ago(2) })]) expect(r.status).toBe(423);
    expect((await acc("POST", `/api/periods/${z.id}/reopen`, { reason: "দরকার" })).status).toBe(403); expect((await f.owner("POST", `/api/periods/${z.id}/reopen`, { reason: "" })).status).toBe(422); await ok(f.owner("POST", `/api/periods/${z.id}/reopen`, { reason: "ভুল খরচ ছিল" })); await ok(f.owner("POST", `/api/expenses/${e.id}/undo`, { reason: "ভুল" }));
    expect((await f.owner("POST", "/api/periods/close", { kind: "month", period: today.slice(0, 7) })).status).toBe(422);
  });
});
void rate4;
