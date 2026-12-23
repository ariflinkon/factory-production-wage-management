import { afterAll, describe, expect, it } from "vitest";
import { ago, db, factory, ok, qty, rate4, taka, uuid } from "./kit.ts";
afterAll(() => db.close());
const sum = (a: any[], k = "amount") => a.reduce((s, v) => s + Number(v[k]), 0);

describe("মজুরি: পুরো পথ", () => {
  it("T01 T09 T20 কাজ থেকে স্লিপ; রেট না থাকলে আলাদা তালিকা", async () => {
    const f = await factory();
    const w = await f.worker("রহিমা");
    await f.rate("সেলাই", "4.20");
    await ok(f.work(w.id, "সেলাই", ago(5), 115, { rejectM: qty(5) }));
    const e = await ok(f.work(w.id, "আয়রন", ago(5), 10));
    expect(e.rateMissing).toBe(true);
    const r = await f.run(ago(7), ago(1));
    let s = await f.slip(r.id, w.id);
    expect(s.net).toBe(taka("483"));
    expect(s.lines).toHaveLength(1);
    expect(r.unpriced).toBe(1);
    expect((await ok(f.owner("GET", "/api/rates/missing"))).list[0].goodM).toBe(qty(10));
    await f.rate("আয়রন", "2");
    await f.rate("সেলাই", "5", ago(4));
    expect((await ok(f.owner("GET", "/api/rates/missing"))).list).toEqual([]);
    await ok(f.owner("POST", `/api/runs/${r.id}/rebuild`, {}));
    s = await f.slip(r.id, w.id);
    expect(s.net).toBe(taka("503"));
    expect(s.lines.find((l: any) => l.rateE4 === rate4("4.20")).amount).toBe(taka("483"));
  });
  it("T03 দলের ভাগ হাজিরা অনুপাতে", async () => {
    const f = await factory();
    const team = await ok(f.owner("POST", "/api/teams", { name: "ক দল", split: "attendance" }));
    const ws = [await f.worker("ক", { teamId: team.id }), await f.worker("খ", { teamId: team.id }), await f.worker("গ", { teamId: team.id })];
    await f.rate("প্যাকিং", "3");
    await ok(f.owner("POST", "/api/attendance", { rows: ws.map((w, i) => ({ workerId: w.id, date: ago(3), status: i === 2 ? "half" : "present" })) }));
    await ok(f.owner("POST", "/api/work", { id: uuid(), teamId: team.id, productId: f.product, stepId: f.step("প্যাকিং"), date: ago(3), goodM: qty(600) }));
    const r = await f.run(ago(7), ago(1));
    const nets = await Promise.all(ws.map(async (w) => (await f.slip(r.id, w.id)).net));
    expect(nets).toEqual([taka("720"), taka("720"), taka("360")]);
  });
  it("T05 T16 অগ্রিমের কিস্তি, আগের পাওনা ও সীমা", async () => {
    const f = await factory();
    await f.rate("সেলাই", "10");
    const a = await f.worker("ক", { oldAdvance: { amount: taka("5000"), instalment: taka("1000"), date: ago(30) }, oldDue: { amount: taka("300"), date: ago(30) } });
    const b = await f.worker("খ", { oldAdvance: { amount: taka("5000"), instalment: taka("1000"), date: ago(30) } });
    await ok(f.work(a.id, "সেলাই", ago(4), 650));
    await ok(f.work(b.id, "সেলাই", ago(4), 240));
    const r = await f.run(ago(7), ago(1));
    expect((await f.slip(r.id, a.id)).net).toBe(taka("5800"));
    const sb = await f.slip(r.id, b.id);
    expect([sb.loanCut, sb.net]).toEqual([taka("800"), taka("1600")]);
    await f.approve(r.id);
    const left = async (id: string) => (await ok(f.owner("GET", `/api/workers/${id}`))).loans[0].left;
    expect([await left(a.id), await left(b.id)]).toEqual([taka("4000"), taka("4200")]);
  });
  it("T17 T18 T24 লক হওয়ার পর সংশোধন ও দেরির কাজ পরের হিসাবে; পুরোনো স্লিপ অপরিবর্তিত", async () => {
    const f = await factory();
    await f.rate("সেলাই", "4.20");
    const w = await f.worker("ক"), late = await f.worker("দেরি");
    const e = await ok(f.work(w.id, "সেলাই", ago(12), 100));
    await ok(f.work(late.id, "সেলাই", ago(12), 50));
    const r1 = await f.run(ago(14), ago(8));
    await f.approve(r1.id);
    const before = await f.slip(r1.id, w.id);
    await ok(f.owner("POST", `/api/work/${e.id}/correct`, { id: uuid(), goodM: qty(90), reason: "গোনায় ভুল" }));
    await ok(f.work(late.id, "সেলাই", ago(11), 10));
    expect((await f.owner("POST", "/api/rates", { productId: f.product, stepId: f.step("সেলাই"), from: ago(12), rateE4: rate4("9") })).body.error.code).toBe("RATE_LOCKED");
    const r2 = await f.run(ago(7), ago(1));
    const s = await f.slip(r2.id, w.id), l = await f.slip(r2.id, late.id);
    expect(s.lines[0]).toMatchObject({ kind: "correction", amount: -taka("42") });
    expect(s.net).toBe(taka("378"));
    expect(l.lines[0]).toMatchObject({ kind: "late", ref: ago(11), amount: taka("42") });
    expect(await f.slip(r1.id, w.id)).toEqual(before);
    // database নিজেও বদলাতে দেয় না
    await expect(f.tx((tx) => tx.wageSlip.updateMany({ where: { runId: r1.id }, data: { net: 1 } }))).rejects.toThrow();
    await expect(f.tx((tx) => tx.ledgerEntry.updateMany({ data: { amount: 1 } }))).rejects.toThrow();
    await expect(f.tx((tx) => tx.workEntry.updateMany({ data: { goodM: 1 } }))).rejects.toThrow();
  });
  it("T17 হাতে ৳০, পরের মেয়াদে −৳৩০০", async () => {
    const f = await factory();
    await f.rate("সেলাই", "10");
    const w = await f.worker("ক", { oldDue: { amount: -taka("800"), date: ago(20) } });
    await ok(f.work(w.id, "সেলাই", ago(4), 50));
    const r = await f.run(ago(7), ago(1)), s = await f.slip(r.id, w.id);
    expect([s.net, s.carry]).toEqual([0, -taka("300")]);
    await f.approve(r.id);
    expect((await ok(f.owner("GET", `/api/workers/${w.id}`))).due).toBe(-taka("300"));
  });
  it("T21 random: স্লিপ = ledger = পরিশোধ + বাকি", async () => {
    const f = await factory();
    await f.rate("সেলাই", "3.375"); await f.rate("কাটিং", "0.125");
    const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a));
    const ws = [];
    for (let i = 0; i < 12; i++) ws.push(await f.worker("ক" + i, { oldDue: { amount: rnd(-50000, 50000), date: ago(30) }, oldAdvance: i % 3 ? { amount: rnd(10000, 300000), instalment: rnd(1000, 90000), date: ago(30) } : null }));
    for (const w of ws) for (let d = 1; d < 7; d++) await ok(f.work(w.id, d % 2 ? "সেলাই" : "কাটিং", ago(d), rnd(1, 400)));
    const r = await f.run(ago(7), ago(1));
    await f.approve(r.id);
    const run = await ok(f.owner("GET", `/api/runs/${r.id}`));
    const items = run.slips.filter((s: any) => s.net > 0).map((s: any) => ({ slipId: s.id, amount: Math.max(1, rnd(1, s.net + 1)) }));
    await ok(f.owner("POST", `/api/runs/${r.id}/pay`, { date: ago(0), method: "cash", items }));
    const after = await ok(f.owner("GET", `/api/runs/${r.id}`));
    const { ledger, balances } = await f.tx(async (tx) => ({ ledger: await tx.ledgerEntry.findMany(), balances: await tx.balance.findMany() }));
    for (const s of after.slips) {
      expect(sum(s.lines.filter((l: any) => l.kind !== "absence"))).toBe(s.gross);
      expect(s.prior + s.gross - s.cuts - s.loanCut).toBe(s.net + s.carry);
      expect(sum(ledger.filter((l) => l.book === "wage" && l.subjectId === s.workerId))).toBe(s.net + s.carry - s.paid);
    }
    for (const b of balances) expect(sum(ledger.filter((l) => l.book === b.book && l.subjectId === b.subjectId))).toBe(Number(b.amount));
    expect(-sum(ledger.filter((l) => l.kind === "wage"))).toBe(sum(after.slips, "paid"));
  });
  it("মাসিক মজুরি, ওভারটাইম, অনুপস্থিতি ও মাঝখানে যোগদান (T04)", async () => {
    const f = await factory();
    const w = await f.worker("মাসিক", { wageType: "monthly", payCycle: "monthly", wage: { basic: taka("8000"), houseRent: taka("3000") } });
    const month = ago(35).slice(0, 7), from = month + "-01", last = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).getUTCDate(), to = `${month}-${last}`;
    const mid = await f.worker("নতুন", { wageType: "monthly", payCycle: "monthly", joinDate: `${month}-16`, wage: { basic: taka("9000") } });
    await ok(f.owner("POST", "/api/attendance", { rows: [{ workerId: w.id, date: `${month}-02`, status: "present", otMin: 600 }, { workerId: w.id, date: `${month}-03`, status: "absent" }] }));
    const r = await f.run(from, to, "monthly"), s = await f.slip(r.id, w.id);
    expect(s.lines.find((l: any) => l.kind === "overtime").amount).toBe(taka("769.23"));
    expect(s.lines.find((l: any) => l.kind === "absence").amount).toBe(taka("266.67"));
    expect(s.net).toBe(taka("11502.56"));
    expect((await f.slip(r.id, mid.id)).gross).toBe(Math.round((900000 * (last - 15)) / last));
  });
  it("পরিশোধ ব্যর্থ হলে পাওনা ফেরে; বেশি দেওয়া যায় না; অনুমোদনের আগে দেওয়া যায় না", async () => {
    const f = await factory();
    await f.rate("সেলাই", "10");
    const w = await f.worker("ক", { payMethod: "bkash", payNumber: "01712345678" });
    await ok(f.work(w.id, "সেলাই", ago(3), 100));
    const r = await f.run(ago(7), ago(1)), s = await f.slip(r.id, w.id);
    const pay = (amount: number) => f.owner("POST", `/api/runs/${r.id}/pay`, { date: ago(0), method: "bkash", items: [{ slipId: s.id, amount }] });
    expect((await pay(100)).status).toBe(409);
    expect((await f.owner("POST", `/api/runs/${r.id}/move`, { to: "approved" })).status).toBe(409);
    await f.approve(r.id);
    expect((await pay(s.net + 1)).status).toBe(422);
    await ok(pay(s.net));
    const p = (await ok(f.owner("GET", `/api/runs/${r.id}/payments`)))[0];
    await ok(f.owner("POST", `/api/payments/${p.id}/failed`, { reason: "নম্বর বন্ধ" }));
    expect((await f.slip(r.id, w.id)).paid).toBe(0);
    expect((await ok(f.owner("GET", `/api/workers/${w.id}`))).due).toBe(s.net);
  });
  it("গতি: ১৫০ শ্রমিক, ৪০,০০০ লাইন, ৫ সেকেন্ডের কম", async () => {
    const f = await factory();
    await f.rate("সেলাই", "4.20"); await f.rate("কাটিং", "1.15");
    const ids: string[] = [];
    await f.tx(async (tx) => {
      const made = await tx.worker.createManyAndReturn({ data: Array.from({ length: 150 }, (_, i) => ({ code: "P" + i, name: "শ্রমিক " + i, joinDate: ago(400), payCycle: "monthly" })) as any });
      ids.push(...made.map((m) => m.id));
      const rows = Array.from({ length: 40_000 }, (_, i) => ({ date: ago(1 + (i % 28)), workerId: ids[i % 150], productId: f.product, stepId: f.step(i % 3 ? "সেলাই" : "কাটিং"), goodM: 1000 * (1 + (i % 40)), status: "approved" }));
      for (let i = 0; i < rows.length; i += 4000) await tx.workEntry.createMany({ data: rows.slice(i, i + 4000) as any });
    });
    const t = performance.now();
    const r = await f.run(ago(28), ago(1), "monthly");
    const ms = performance.now() - t;
    console.log(`৪০,০০০ লাইন: ${Math.round(ms)} ms`);
    expect(r.slips).toBe(150);
    expect(ms).toBeLessThan(5000);
  });
});
