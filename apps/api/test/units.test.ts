import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ago, api, db, factory, ok, qty, taka, today, uuid, type Factory } from "./kit.ts";
import { FakeAi } from "./fake-ai.ts";
import { savePlatformSetting } from "../src/lib/platform.ts";
import { toRow } from "../src/lib/ai.ts";
const ai = new FakeAi(), say = (body: unknown, stop?: string) => { ai.answer = () => ({ body, stop }); };
beforeAll(() => ai.start(4988));
afterAll(async () => { ai.stop(); await savePlatformSetting("ai", { on: false }, "test"); await db.close(); });
const pub = async (path: string, body: object) => { const r = await api.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() as any, raw: r }; };
const two = async (f: Factory) => [(await ok(f.owner("POST", "/api/units", { name: "মিরপুর" }))).id, (await ok(f.owner("POST", "/api/units", { name: "সাভার" }))).id] as [string, string];

describe("ইউনিট", () => {
  it("ইউনিটের লাভের যোগফল = মাসের লাভ; বদলির আগের মজুরি আগের ইউনিটে", async () => {
    const f = await factory(), [a, b] = await two(f), s = f.step("সেলাই"); await f.tx((tx) => tx.productStep.deleteMany({ where: { productId: f.product, stepId: { not: s } } })); await f.rate("সেলাই", "10");
    const r1 = await f.worker("রহিম", { unitId: a }), r2 = await f.worker("করিম", { unitId: b }), from = ago(6), lots: string[] = [];
    for (const [u, q, w] of [[a, 100, r1], [b, 50, r2]] as const) { const l = await ok(f.owner("POST", "/api/lots", { productId: f.product, qtyM: qty(q), unitId: u })); lots.push(l.id); await ok(f.work(w.id, "সেলাই", ago(3), q, { lotId: l.id })); await ok(f.owner("POST", `/api/lots/${l.id}/receive`, { qtyM: qty(q), date: ago(2) })); }
    await ok(f.work(r1.id, "সেলাই", ago(3), 7)); // লট ছাড়া কাজ: ৭০ টাকা
    const run = await f.run(from, ago(1)); await f.approve(run.id);
    const p = (await ok(f.owner("POST", "/api/parties", { kind: "buyer", name: "মেসার্স" }))).id; await ok(f.owner("POST", "/api/deliveries", { id: uuid(), partyId: p, date: ago(1), lines: [{ productId: f.product, qtyM: qty(120), price: taka("25") }] }));
    await ok(f.owner("POST", "/api/expenses", { date: ago(1), category: "rent", amount: taka("333") }));
    await ok(f.owner("POST", "/api/transfers", { workerIds: [r1.id], toUnitId: b, date: today })); expect((await f.owner("POST", "/api/transfers", { workerIds: [r1.id], toUnitId: a, date: ago(2) })).status).toBe(422);
    const q = `?from=${ago(20)}&to=${today}`, unit = await ok(f.owner("GET", `/api/reports/unit${q}`)), month = await ok(f.owner("GET", `/api/reports/month${q}`)), sum = (rows: any[], k: string) => rows.reduce((t, r) => t + r[k], 0);
    const invoices = await ok(f.owner("GET", `/api/reports/buyer${q}`)); expect(sum(unit.rows, "net")).toBe(sum(invoices.rows, "net")); expect(sum(unit.rows, "cost")).toBe(sum(invoices.rows, "cost"));
    expect(sum(unit.rows, "profit")).toBe(sum(month.rows, "amount"));
    expect(unit.rows[0]).toMatchObject({ name: "মিরপুর", net: taka("2500"), loose: taka("70") }); expect(unit.rows[1]).toMatchObject({ name: "সাভার", net: taka("500"), loose: 0 });
    const o = await ok(f.owner("GET", "/api/units/overview")); expect(o.units.map((u: any) => u.workers)).toEqual([0, 2]); expect(o.moves[0]).toMatchObject({ from: "মিরপুর", to: "সাভার", date: today });
    expect((await (await f.as("accountant"))("GET", "/api/reports/unit")).status).toBe(403); expect((await (await f.as("supervisor"))("POST", "/api/transfers", { workerIds: [r1.id], toUnitId: a, date: today })).status).toBe(403);
  });
});
describe("ফ্লোরের TV", () => {
  it("টার্গেট, অর্জন ও আটকে থাকা ধাপ; নাম বা মজুরি নয়; বাতিল করলে সাথে সাথে বন্ধ", async () => {
    const f = await factory(), [a] = await two(f), w = await f.worker("গোপন নাম"); await f.rate("সেলাই", "777"); const first = (await f.tx((tx) => tx.productStep.findFirst({ where: { productId: f.product }, orderBy: { seq: "asc" } })))!.stepId;
    const l = await ok(f.owner("POST", "/api/lots", { productId: f.product, qtyM: qty(80), unitId: a })), other = await ok(f.owner("POST", "/api/lots", { productId: f.product, qtyM: qty(30) }));
    await ok(f.owner("POST", "/api/assignments", { lotId: l.id, stepId: first, workerId: w.id, date: today, targetM: qty(40) }));
    for (const [id, q] of [[l.id, 25], [other.id, 9]] as const) await ok(f.owner("POST", "/api/work", { id: uuid(), workerId: w.id, productId: f.product, stepId: first, lotId: id, date: today, goodM: qty(q), confirm: true }));
    await ok(f.owner("POST", `/api/lots/${l.id}/move`, { to: "paused", reason: "সুতা নেই" }));
    const token = (await ok(f.owner("POST", "/api/tv", { label: "সেলাই ফ্লোর", unitId: a }))).url.split("#")[1], all = (await ok(f.owner("POST", "/api/tv", { label: "সব" }))).url.split("#")[1], tv = await pub("/api/public/tv", { token });
    expect(tv.status).toBe(200); expect(tv.raw.headers.get("x-robots-tag")).toContain("noindex"); expect(tv.body.steps.find((s: any) => s.targetM)).toMatchObject({ targetM: qty(40), doneM: qty(25) }); expect(tv.body.stuck[0]).toMatchObject({ paused: "সুতা নেই", waitingM: expect.any(Number) });
    expect((await pub("/api/public/tv", { token: all })).body.steps[0].doneM).toBe(qty(34)); expect(JSON.stringify(tv.body)).not.toMatch(/গোপন|777|workerId|rate/);
    expect((await pub("/api/public/worker", { token })).status).toBe(404);
    const list = await ok(f.owner("GET", "/api/tv")); expect(JSON.stringify(list)).not.toContain(token); await ok(f.owner("POST", `/api/tv/${list.find((v: any) => v.unitId).id}/revoke`)); expect((await pub("/api/public/tv", { token })).status).toBe(404); expect((await pub("/api/public/tv", { token: all })).status).toBe(200);
    expect((await (await f.as("manager"))("GET", "/api/tv")).status).toBe(403);
  });
});
describe("TV জোড়া দেওয়া", () => {
  it("TV-র কোড মালিক লিখলে TV token পায়, একবারই; অন্য TV পায় না", async () => {
    const f = await factory(), tv = (await pub("/api/public/tv/start", {})).body, other = (await pub("/api/public/tv/start", {})).body;
    expect((await pub("/api/public/tv/claim", tv)).body).toEqual({ wait: true }); expect((await f.owner("POST", "/api/tv", { label: "ক", code: tv.code === "000000" ? "000001" : "000000" })).status).toBe(404);
    await ok(f.owner("POST", "/api/tv", { label: "ক", code: tv.code })); expect((await pub("/api/public/tv/claim", { code: tv.code, secret: other.secret })).status).toBe(404);
    const got = (await pub("/api/public/tv/claim", tv)).body.token; expect((await pub("/api/public/tv", { token: got })).body.label).toBe("ক"); expect((await pub("/api/public/tv/claim", tv)).status).toBe(404); expect((await f.owner("POST", "/api/tv", { label: "খ", code: tv.code })).status).toBe(404);
  });
});
describe("AI খসড়া", () => {
  const png = "data:image/png;base64," + Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").toString("base64");
  it("ডিফল্ট বন্ধ ও লুকানো; সম্মতি ছাড়া কিছু যায় না; ফল শুধু খসড়া", async () => {
    const f = await factory(), w = await f.worker("রহিমা"), text = { text: "রহিমা সেলাই চল্লিশ পিস" }; process.env.AI_BASE_URL = "http://127.0.0.1:4988"; delete process.env.AI_API_KEY; ai.sent = [];
    expect((await ok(f.owner("GET", "/api/me"))).ai).toBeUndefined(); expect((await f.owner("POST", "/api/ai/read", text)).status).toBe(404);
    process.env.AI_API_KEY = "k"; await savePlatformSetting("ai", { on: true }, "test"); expect((await ok(f.owner("GET", "/api/me"))).ai).toBe(true);
    expect((await f.owner("POST", "/api/ai/read", text)).body.error.code).toBe("AI_CONSENT"); expect(ai.sent.length).toBe(0); expect((await (await f.as("manager"))("POST", "/api/ai/consent", { on: true })).status).toBe(403);
    await ok(f.owner("POST", "/api/ai/consent", { on: true }));
    const k = (await f.tx((tx) => tx.productStep.findMany({ where: { productId: f.product }, orderBy: { seq: "asc" } }))).findIndex((s) => s.stepId === f.step("সেলাই")) + 1;
    say({ unread: "", rows: [{ read: "রহিমা সেলাই চল্লিশ", worker: w.code, product: "P1", step: `P1S${k}`, size: "", good: "40", reject: "0", repair: "0", sure: true }, { read: "অচেনা", worker: "999", product: "P9", step: "P9S9", size: "", good: "অনেক", reject: "0", repair: "0", sure: true }] });
    const before = await f.tx((tx) => tx.workEntry.count()), d = await ok(f.owner("POST", "/api/ai/read", text));
    expect(d.rows[0]).toMatchObject({ workerId: w.id, productId: f.product, stepId: f.step("সেলাই"), good: "40", sure: true }); expect(d.rows[1]).toMatchObject({ workerId: null, productId: null, stepId: null, good: "0", sure: false });
    expect(await f.tx((tx) => tx.workEntry.count())).toBe(before); expect(ai.sent[0].model).toBe("claude-opus-5-6"); expect(ai.sent[0].output_config.format.type).toBe("json_schema");
    await ok(f.owner("POST", "/api/ai/read", { photo: png })); expect(ai.sent[1].messages[0].content[0]).toMatchObject({ type: "image", source: { media_type: "image/png" } }); expect(await f.tx((tx) => tx.storedFile.count())).toBe(0);
    say({}, "refusal"); expect((await f.owner("POST", "/api/ai/read", text)).status).toBe(503); ai.answer = null; expect((await f.owner("POST", "/api/ai/read", text)).body.error.code).toBe("AI_FAILED");
    await ok(f.owner("POST", `/api/ai/drafts/${d.id}/close`, { saved: 0 })); await ok(f.owner("POST", "/api/ai/consent", { on: false })); expect((await f.owner("POST", "/api/ai/read", text)).status).toBe(403);
  });
  it("সুপারভাইজারের তালিকায় শুধু নিজের দলের নাম বাইরে যায়", async () => {
    const f = await factory(), team = await ok(f.owner("POST", "/api/teams", { name: "ক" })); await f.worker("নিজের", { teamId: team.id }); await f.worker("অন্যের"); await ok(f.owner("POST", "/api/ai/consent", { on: true }));
    say({ unread: "", rows: [] }); ai.sent = []; await ok((await f.as("supervisor", "web", { teamIds: [team.id] }))("POST", "/api/ai/read", { text: "কিছু একটা" })); const out = JSON.stringify(ai.sent[0]); expect(out).toContain("নিজের"); expect(out).not.toContain("অন্যের");
  });
  it("মেলানো: তালিকার বাইরের ধাপ বা সাইজ খালি থাকে", () => {
    const k = { workers: [{ id: "w", code: "001", name: "ক" }], products: [{ id: "p", name: "জুতা", sizes: ["৪০"], steps: [{ id: "s", name: "কাটিং" }] }] }, r = { read: "x", worker: "001", product: "P1", step: "P1S1", size: "৪১", good: "12", reject: "0", repair: "0", sure: true };
    expect(toRow(k, r)).toMatchObject({ workerId: "w", stepId: "s", size: null, good: "12", sure: true }); expect(toRow(k, { ...r, step: "P1S2" })).toMatchObject({ productId: "p", stepId: null, sure: false }); expect(toRow(k, { ...r, good: "১২" })).toMatchObject({ good: "0", sure: false });
  });
});
