import { afterAll, describe, expect, it } from "vitest";
import { ago, addDays, db, factory, ok, qty, rate4, taka, today, uuid, type Factory } from "./kit.ts";
afterAll(() => db.close());

async function store(f: Factory) {
  const wh = (await ok(f.owner("GET", "/api/warehouses")))[0].id as string;
  const material = async (name: string, over: object = {}) => (await ok(f.owner("POST", "/api/materials", { name, unit: "গজ", ...over }))).id as string;
  const buy = (materialId: string, q: string, tk: string, over: object = {}, line: object = {}) => ok(f.owner("POST", "/api/stock/purchase", { id: uuid(), warehouseId: wh, date: ago(3), lines: [{ materialId, qtyM: qty(q), value: taka(tk), ...line }], paid: taka(tk), confirm: true, ...over }));
  const stock = async (id: string) => (await ok(f.owner("GET", "/api/stock"))).find((m: any) => m.id === id);
  return { wh, material, buy, stock };
}
const party = async (f: Factory, kind: string, name = "মেসার্স করিম") => (await ok(f.owner("POST", "/api/parties", { kind, name }))).id as string;
const due = async (f: Factory, id: string) => (await ok(f.owner("GET", `/api/parties/${id}`))).balance as number;

describe("কাঁচামাল", () => {
  it("T06 নিয়ম ১৫০, দেওয়া ১৬৫, ফেরত ৫: ব্যবহার ১৬০, বেশি ১০; বেশি দিলে সতর্কতা", async () => {
    const f = await factory(), s = await store(f), cloth = await s.material("কাপড়");
    await s.buy(cloth, "300", "30000");
    await ok(f.owner("POST", "/api/bom", { productId: f.product, lines: [{ materialId: cloth, qtyM: qty("1.5") }] }));
    const lot = await ok(f.owner("POST", "/api/lots", { productId: f.product, qtyM: qty(100) }));
    const give = (q: number, over: object = {}) => f.owner("POST", "/api/stock/issue", { id: uuid(), date: ago(2), warehouseId: s.wh, lotId: lot.id, lines: [{ materialId: cloth, qtyM: qty(q) }], ...over });
    await ok(give(150));
    const more = await give(15);
    expect(more.status).toBe(409);
    expect(more.body.error.data.confirm).toEqual(["over_norm"]);
    await ok(give(15, { confirm: true }));
    await ok(f.owner("POST", "/api/stock/return", { id: uuid(), date: ago(1), warehouseId: s.wh, lotId: lot.id, lines: [{ materialId: cloth, qtyM: qty(5) }] }));
    const m = (await ok(f.owner("GET", `/api/lots/${lot.id}`))).materials[0];
    expect(m).toMatchObject({ normM: qty(150), usedM: qty(160), excessM: qty(10), value: taka("16000") });
    expect(await s.stock(cloth)).toMatchObject({ qtyM: qty(140), value: taka("14000") });
  });
  it("চলমান গড়, স্টকের বেশি নয়, স্টোরকিপার দাম পায় না, পরে বসানো দাম লটে যায়", async () => {
    const f = await factory(), s = await store(f), thread = await s.material("সুতা"), keeper = await f.as("storekeeper");
    await s.buy(thread, "10", "100"); await s.buy(thread, "10", "200");
    expect((await s.stock(thread)).avg).toBe(taka("15"));
    const lot = await ok(f.owner("POST", "/api/lots", { productId: f.product, qtyM: qty(10) }));
    const give = (who: typeof keeper, q: number, over: object = {}) => who("POST", "/api/stock/issue", { id: uuid(), date: ago(1), warehouseId: s.wh, lotId: lot.id, lines: [{ materialId: thread, qtyM: qty(q) }], ...over });
    expect((await give(keeper, 21, { confirm: true })).body.error.code).toBe("OVER_STOCK");
    expect((await give(f.owner, 21)).body.error.data.confirm).toEqual(["over_stock"]);
    expect(await ok(give(keeper, 20))).not.toHaveProperty("value");
    expect(await s.stock(thread)).toMatchObject({ qtyM: 0, value: 0 });
    await ok(keeper("POST", "/api/stock/purchase", { id: uuid(), warehouseId: s.wh, date: today, lines: [{ materialId: thread, qtyM: qty(4) }] }));
    for (const p of ["/api/stock", "/api/stock/moves", `/api/lots/${lot.id}`, "/api/stock/need"]) expect(JSON.stringify(await ok(keeper("GET", p)))).not.toMatch(/"(value|avg|cost|price|contractAmount)"/);
    await ok(give(keeper, 1));
    const u = await ok(f.owner("GET", "/api/stock/unpriced"));
    expect(u).toHaveLength(1);
    await ok(f.owner("POST", `/api/stock/moves/${u[0].id}/price`, { value: taka("80") }));
    expect(await s.stock(thread)).toMatchObject({ qtyM: qty(3), value: taka("60") });
    expect((await ok(f.owner("GET", `/api/lots/${lot.id}`))).materials[0].value).toBe(taka("320"));
  });
  it("মেয়াদ আগে যার, সে আগে বের হয়; গোনায় পার্থক্য হলে কারণ লাগে; ভুল কেনা বাতিল", async () => {
    const f = await factory(), s = await store(f), egg = await s.material("ডিম", { unit: "হালি", perishable: true }), sup = await party(f, "supplier");
    expect((await f.owner("POST", "/api/stock/purchase", { id: uuid(), warehouseId: s.wh, date: today, lines: [{ materialId: egg, qtyM: qty(5), value: 1 }], paid: 1 })).status).toBe(422);
    await s.buy(egg, "10", "500", {}, { batch: "খ", expiry: addDays(today, 9) });
    const b = await s.buy(egg, "10", "500", { partyId: sup, paid: taka("200") }, { batch: "ক", expiry: addDays(today, 3) });
    expect(await due(f, sup)).toBe(-taka("300"));
    await ok(f.owner("POST", "/api/stock/waste", { id: uuid(), date: today, warehouseId: s.wh, materialId: egg, qtyM: qty(4), reason: "ভেঙেছে" }));
    expect((await s.stock(egg)).batches.map((v: any) => [v.batch, v.qtyM])).toEqual([["ক", qty(6)], ["খ", qty(10)]]);
    const count = (reason?: string) => f.owner("POST", "/api/stock/count", { id: uuid(), date: today, warehouseId: s.wh, lines: [{ materialId: egg, countedM: qty(15), reason }] });
    expect((await count()).body.error.code).toBe("REASON");
    await ok(count("গোনায় ভুল ছিল"));
    expect((await s.stock(egg)).qtyM).toBe(qty(15));
    const soap = await s.material("সাবান"), p = await s.buy(soap, "5", "50", { partyId: sup, paid: 0 });
    await ok(f.owner("POST", `/api/stock/docs/${p.id}/undo`, { reason: "দুবার লেখা" }));
    expect((await s.stock(soap)).qtyM).toBe(0);
    expect(await due(f, sup)).toBe(-taka("300"));
    expect((await f.owner("POST", `/api/stock/docs/${p.id}/undo`, { reason: "আবার" })).status).toBe(409);
    expect(b.total).toBe(taka("500"));
  });
  it("ক্রেতার মাল আলাদা থাকে, নিজের খরচে ধরে না", async () => {
    const f = await factory(), s = await store(f), cloth = await s.material("কাপড়"), buyer = await party(f, "buyer");
    await ok(f.owner("POST", "/api/stock/party-in", { id: uuid(), partyId: buyer, warehouseId: s.wh, date: ago(1), lines: [{ materialId: cloth, qtyM: qty(50) }] }));
    expect(await s.stock(cloth)).toMatchObject({ qtyM: 0, theirsM: qty(50) });
    const lot = await ok(f.owner("POST", "/api/lots", { productId: f.product, qtyM: qty(20) }));
    await ok(f.owner("POST", "/api/stock/issue", { id: uuid(), date: ago(1), warehouseId: s.wh, lotId: lot.id, owned: false, lines: [{ materialId: cloth, qtyM: qty(30) }] }));
    expect((await ok(f.owner("GET", `/api/lots/${lot.id}`))).materials[0]).toMatchObject({ usedM: qty(30), value: 0 });
    expect((await s.stock(cloth)).theirsM).toBe(qty(20));
  });
});

describe("অর্ডার ও লট", () => {
  it("অর্ডার থেকে লট, কেনার তালিকা, রেসিপির version, ভাগ ও জোড়া", async () => {
    const f = await factory(), s = await store(f), cloth = await s.material("কাপড়"), buyer = await party(f, "buyer");
    await s.buy(cloth, "50", "5000");
    const v1 = await ok(f.owner("POST", "/api/bom", { productId: f.product, wasteBp: 200, lines: [{ materialId: cloth, qtyM: qty("150"), per: 100 }] }));
    const o = await ok(f.owner("POST", "/api/orders", { partyId: buyer, date: ago(5), dueDate: addDays(today, 5), advance: taka("5000"), lines: [{ productId: f.product, size: "M", qtyM: qty(120), price: taka("250") }, { productId: f.product, size: "L", qtyM: qty(80), price: taka("255.50") }] }));
    expect(await due(f, buyer)).toBe(-taka("5000"));
    const need = async () => (await ok(f.owner("GET", `/api/stock/need?orderId=${o.id}`))).rows[0];
    expect(await need()).toMatchObject({ needM: qty(306), haveM: qty(50), buyM: qty(256) });
    expect((await ok(f.owner("POST", `/api/orders/${o.id}/lots`, { lotSizeM: qty(60) }))).lots).toHaveLength(4);
    expect((await f.owner("POST", `/api/orders/${o.id}/lots`, {})).status).toBe(409);
    expect((await need()).needM).toBe(qty(306));
    await ok(f.owner("POST", "/api/bom", { productId: f.product, lines: [{ materialId: cloth, qtyM: qty(2) }] }));
    const d = await ok(f.owner("GET", `/api/orders/${o.id}`));
    expect(d).toMatchObject({ status: "production", total: taka("50440") });
    const [a, b] = d.lots.filter((l: any) => l.size === "M");
    expect((await ok(f.owner("GET", `/api/lots/${a.id}`))).bomVersionId).toBe(v1.id);
    const w = await f.worker("রহিম"); await f.rate("কাটিং", "3");
    await ok(f.work(w.id, "কাটিং", ago(1), 20, { lotId: a.id }));
    expect((await f.owner("POST", `/api/lots/${a.id}/split`, { qtyM: qty(41) })).body.error.code).toBe("OVER_FREE");
    const part = await ok(f.owner("POST", `/api/lots/${a.id}/split`, { qtyM: qty(30) }));
    expect((await f.owner("POST", `/api/lots/${b.id}/merge`, { from: a.id })).status).toBe(409);
    await ok(f.owner("POST", `/api/lots/${b.id}/merge`, { from: part.id }));
    const lots = (await ok(f.owner("GET", `/api/orders/${o.id}`))).lots;
    expect(lots.filter((l: any) => l.size === "M").map((l: any) => l.qtyM).sort()).toEqual([qty(30), qty(90)]);
    const sup = await f.as("supervisor"), seen = JSON.stringify([await ok(sup("GET", `/api/orders/${o.id}`)), await ok(sup("GET", "/api/orders")), await ok(sup("GET", "/api/lots"))]);
    expect(seen).not.toMatch(/"(price|total|advance|discount|contractAmount|cost)"/);
  });
  it("T10 বাইরে পাঠানো পিসও আগের ধাপের হিসাবে; ঘাটতি, বিল ও বকেয়া", async () => {
    const f = await factory(), con = await party(f, "contractor", "জামাল"), w = await f.worker("রহিম"), lot = await f.lot(100);
    await f.rate("কাটিং", "3"); await f.rate("সেলাই", "8");
    await ok(f.work(w.id, "কাটিং", ago(3), 100, { lotId: lot.id }));
    const id = uuid(), send = (q: number, i = uuid()) => f.owner("POST", "/api/sub", { id: i, partyId: con, lotId: lot.id, stepId: f.step("সেলাই"), qtyM: qty(q), rateE4: rate4("7.125"), date: ago(2) });
    expect((await send(110)).body.error.code).toBe("OVER_PREVIOUS");
    await ok(send(60, id));
    expect((await f.work(w.id, "সেলাই", ago(1), 41, { lotId: lot.id })).body.error.code).toBe("OVER_PREVIOUS");
    await ok(f.work(w.id, "সেলাই", ago(1), 40, { lotId: lot.id }));
    expect((await f.owner("POST", `/api/lots/${lot.id}/move`, { to: "done", confirm: true })).status).toBe(409);
    const back = (b: object) => f.owner("POST", `/api/sub/${id}/return`, { date: today, goodM: 0, ...b });
    await ok(back({ goodM: qty(3) })); await ok(back({ goodM: qty(3) }));
    expect(await due(f, con)).toBe(-taka("42.75"));
    expect((await back({ goodM: qty(55) })).body.error.code).toBe("OVER_RETURN");
    await ok(back({ goodM: qty(50), rejectM: qty(2), lostM: qty(2), deduct: taka("50") }));
    expect(await due(f, con)).toBe(-taka("349"));
    await ok(f.owner("POST", `/api/parties/${con}/money`, { dir: "out", amount: taka("349"), date: today }));
    expect(await due(f, con)).toBe(0);
    const l = await ok(f.owner("GET", `/api/lots/${lot.id}`));
    expect(l.steps.find((s: any) => s.name === "সেলাই")).toMatchObject({ goodM: qty(96), rejectM: qty(4), outM: 0 });
  });
  it("বান্ডিল, লেবেল, জব কার্ড, টার্গেট বনাম অর্জন ও তৈরি মাল", async () => {
    const f = await factory(), w = await f.worker("রহিম"), lot = await ok(f.owner("POST", "/api/lots", { productId: f.product, size: "M", qtyM: qty(50) })), names = f.products[0].steps.map((s: any) => s.name ?? s);
    expect((await ok(f.owner("POST", `/api/lots/${lot.id}/bundles`, { eachM: qty(20) }))).count).toBe(3);
    const d = await ok(f.owner("GET", `/api/lots/${lot.id}`));
    expect(d.bundles.map((b: any) => b.qtyM).sort()).toEqual([qty(10), qty(20), qty(20)]);
    for (const p of [`/api/lots/${lot.id}/labels`, `/api/lots/${lot.id}/labels?size=58`, `/api/print/job-cards?ids=${lot.id}`]) { const r = await f.owner("GET", p); expect(r.status).toBe(200); expect(r.raw.headers.get("content-type")).toBe("application/pdf"); }
    await ok(f.owner("POST", "/api/assignments", { lotId: lot.id, stepId: d.steps[0].stepId, workerId: w.id, date: today, targetM: qty(30) }));
    await ok(f.owner("POST", "/api/work", { id: uuid(), workerId: w.id, productId: f.product, stepId: d.steps[0].stepId, date: today, bundleCode: d.bundles[0].code.toLowerCase(), goodM: qty(20), confirm: true }));
    expect((await ok(f.owner("GET", `/api/assignments?date=${today}`)))[0]).toMatchObject({ targetM: qty(30), doneM: qty(20) });
    expect((await f.owner("POST", `/api/bundles/${d.bundles[0].id}/remove`)).status).toBe(409);
    for (const s of d.steps.slice(1)) await ok(f.owner("POST", "/api/work", { id: uuid(), workerId: w.id, productId: f.product, stepId: s.stepId, date: today, lotId: lot.id, goodM: qty(20), confirm: true }));
    expect((await f.owner("POST", `/api/lots/${lot.id}/receive`, { qtyM: qty(21), date: today })).body.error.code).toBe("OVER_DONE");
    await ok(f.owner("POST", `/api/lots/${lot.id}/receive`, { qtyM: qty(5), date: today }));
    expect((await f.owner("POST", `/api/lots/${lot.id}/move`, { to: "done" })).body.error.data.confirm).toEqual(["short"]);
    await ok(f.owner("POST", `/api/lots/${lot.id}/move`, { to: "done", confirm: true }));
    expect((await ok(f.owner("GET", `/api/lots/${lot.id}`))).receivedM).toBe(qty(20));
    expect(names.length).toBeGreaterThan(3);
  });
  it("মান ও মেশিন: হার, মেরামতের খরচ, নষ্ট ও সার্ভিস", async () => {
    const f = await factory(), w = await f.worker("রহিম"); await f.rate("সেলাই", "5");
    await ok(f.work(w.id, "সেলাই", ago(1), 95, { rejectM: qty(5) }));
    await ok(f.owner("POST", "/api/quality", { date: ago(1), workerId: w.id, stepId: f.step("সেলাই"), reason: "সেলাই বাঁকা", qtyM: qty(5), repairCost: taka("40") }));
    const q = await ok(f.owner("GET", `/api/quality?from=${ago(7)}&to=${today}`));
    expect(q.workers[0]).toMatchObject({ name: "রহিম", bp: 500 }); expect(q.repairCost).toBe(taka("40"));
    const m = await ok(f.owner("POST", "/api/machines", { name: "জুকি", code: "M1", serviceEveryDays: 30, lastService: ago(40) })), log = (b: object) => ok(f.owner("POST", "/api/machine-logs", { date: today, ...b }));
    await log({ machineId: m.id, kind: "breakdown", minutes: 60 }); await log({ kind: "loadshedding", minutes: 90 }); await log({ kind: "generator", litresM: qty(5), cost: taka("550") });
    let l = await ok(f.owner("GET", "/api/machines"));
    expect(l.machines[0]).toMatchObject({ broken: true, stopMin: 60, service: { daysLeft: -10 } }); expect(l).toMatchObject({ powerMin: 90, litresM: qty(5), fuelCost: taka("550") });
    await log({ machineId: m.id, kind: "service", cost: taka("300") }); await log({ machineId: m.id, kind: "fixed" });
    l = await ok(f.owner("GET", "/api/machines"));
    expect(l.machines[0]).toMatchObject({ broken: false, cost: taka("300"), service: { daysLeft: 30 } });
  });
});
