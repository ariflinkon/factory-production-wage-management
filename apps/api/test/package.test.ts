import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ago, api, caller, db, factory, ok, taka } from "./kit.ts";
import { newSession } from "../src/lib/session.ts";
import { FakeHub } from "./fake-hub.ts";
import { checkColours, THEMES } from "../src/lib/brand.ts";
import { platformSetting, savePlatformSetting } from "../src/lib/platform.ts";
import { quote } from "../src/lib/plans.ts";
import { config } from "../src/lib/config.ts";
import { applyAccess } from "../src/lib/geckox.ts";
const hub = new FakeHub(); let admin: (m: string, p: string, b?: unknown) => Promise<{ status: number; body: any }>;
beforeAll(async () => {
  hub.start();
  const o = await db.platform.ownerAccount.create({ data: { externalId: "admin-" + Math.random(), name: "অ্যাডমিন", isAdmin: true } }), s = await newSession({ ownerId: o.id, client: "web", kind: "admin", days: 1 });
  admin = async (m, p, b) => { const r = await api.request("/api/admin" + p, { method: m, headers: { cookie: "ka=" + s.token, "x-k": "1", "Content-Type": "application/json" }, body: b === undefined ? undefined : JSON.stringify(b) }); return { status: r.status, body: await r.json() }; };
});
afterAll(async () => { hub.stop(); await db.close(); });
const cells = (m: string, c: string, b: string, up = 25) => (["mobile", "cloud", "both"] as const).map((p, i) => ({ package: p, workersUpTo: up, termMonths: 1, price: taka([m, c, b][i]!) }));
const post = (path: string, body: object) => { const t = JSON.stringify(body); return api.request(path, { method: "POST", body: t, headers: hub.headers(path, t) }); };

describe("প্যাকেজ, দাম ও সুপার অ্যাডমিন", () => {
  it("T34 T35 দামের নিয়ম, বাড়ানোর অঙ্ক, চলতি মেয়াদ অপরিবর্তিত", async () => {
    for (const both of ["500", "400"]) expect((await admin("PUT", "/prices", { rows: cells("500", "500", both) })).body.error.code).toBe("PRICE_BOTH");
    expect((await admin("PUT", "/prices", { rows: cells("500", "500", "1000") })).body.error.code).toBe("CONFIRM");
    await ok(admin("PUT", "/prices", { rows: cells("500", "500", "800") }));
    const f = await factory({ pack: "mobile", workerLimit: 25 });
    await db.platform.subscription.update({ where: { factoryId: f.id }, data: { price: taka("500"), termMonths: 1 } });
    const want = { package: "both" as const, workersUpTo: 25, termMonths: 1 };
    const q = await ok(f.owner("POST", "/api/package/quote", want));
    expect([q.kind, q.pay, q.daysLeft, q.termDays]).toEqual(["upgrade", taka("150"), 15, 30]);
    const before = await db.platform.subscription.findUnique({ where: { factoryId: f.id } });
    await ok(admin("PUT", "/prices", { rows: cells("700", "700", "1200") }));
    expect(await db.platform.subscription.findUnique({ where: { factoryId: f.id } })).toEqual(before);
    const down = await quote(f.id, { package: "cloud", workersUpTo: 25, termMonths: 1 }, ago(0));
    expect([down.kind, down.now]).toEqual(["later", false]);
    await db.platform.coupon.create({ data: { code: "EID" + f.ext, percent: 10 } });
    await db.platform.subscription.update({ where: { factoryId: f.id }, data: { trial: true } });
    expect((await quote(f.id, { ...want, coupon: "eid" + f.ext }, ago(0))).pay).toBe(taka("1080"));
  });
  it("Android অ্যাপের লিংক শুধু যার প্যাকেজে অ্যাপ আছে সে পায়; ঠিকানা না বসালে কেউ পায় না", async () => {
    const f = await factory(), link = async () => (await ok(f.owner("GET", "/api/me"))).package.appUrl, pack = (p: string) => db.platform.subscription.update({ where: { factoryId: f.id }, data: { package: p } });
    expect(await link()).toBeUndefined(); expect((await api.request("/app")).status).toBe(404);
    config.appDownload = "https://files.example/app.apk";
    try {
      const r = await api.request("/app"); expect([r.status, r.headers.get("location")]).toEqual([302, "https://files.example/app.apk"]);
      expect(await link()).toBe(`${config.appUrl}/app`);
      await pack("mobile"); expect(await link()).toBe(`${config.appUrl}/app`);
      await pack("cloud"); expect(await link()).toBeUndefined();
    } finally { config.appDownload = null; }
  });
  it("T12 অটো চ্যানেল অফ: চিহ্ন নেই, API বন্ধ; ব্র্যান্ড বদলালে কাস্টমার নতুনটি দেখে", async () => {
    const f = await factory(), me = await ok(f.owner("GET", "/api/me"));
    expect(me).not.toHaveProperty("channels"); expect(me).not.toHaveProperty("ai");
    expect(JSON.stringify(me)).not.toMatch(/sms|email/i);
    expect((await f.owner("POST", "/api/messages", { channel: "sms", to: "01712345678", body: "x" })).status).toBe(404);
    const on = { on: true, packages: ["both"], quota: 10 };
    expect((await admin("PUT", "/switches", { channels: { whatsapp: on, sms: on, email: on } })).body.error.code).toBe("NOT_SET");
    expect((await admin("PUT", "/brand", { name: "নতুন নাম", nameEn: "New", color: "#F28C4B" })).body.error.code).toBe("CONTRAST");
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    await ok(admin("PUT", "/brand", { name: "নতুন নাম", nameEn: "New", color: "#1F5C3A", logoLight: png }));
    const b = (await ok(f.owner("GET", "/api/me"))).brand;
    expect([b.name, b.color]).toEqual(["নতুন নাম", "#1F5C3A"]);
    expect((await api.request(b.logoLight)).headers.get("content-type")).toBe("image/png");
    await ok(admin("PUT", "/brand", { name: "উৎপাদন ও মজুরি", nameEn: "Production & Wages", color: "#C2480A", logoLight: null }));
  });
  it("GeckoX-এর Branding পাতা: রং, টাইটেল, ফন্ট, আইকন ও আগেরটায় ফেরা", async () => {
    const start = await platformSetting("brand"), site = async (p: string, b: object = {}) => { const r = await post("/site/admin/branding" + p, b); return { status: r.status, body: await r.json() as any }; };
    expect((await api.request("/site/admin/branding/save", { method: "POST", body: "{}" })).status).toBe(401);
    expect((await site("")).body).toMatchObject({ themes: expect.any(Array), title: null, font: "anek" });
    for (const t of THEMES) checkColours(t.main, t.accent);
    const names = { name: "হিসাব ঘর", name_en: "Hisab Ghor" }, png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    expect((await site("/save", { ...names, main: "#FFD23F" })).body.message).toMatch(/main colour cannot be read/);
    expect((await site("/save", { ...names, accent: "#3A4A55" })).body.message).toMatch(/supporting colour cannot be read/);
    expect((await site("/save", { ...names, font: "comic" })).status).toBe(422);
    const s = await site("/save", { ...names, title: "হিসাব ঘর, কারখানার খাতা", title_en: "", main: "#1D5FA8", accent: "#7FB8F0", font: "baloo", font_en: "inter", pictures: { app: png, favicon: png } });
    expect(s.body).toMatchObject({ main: "#1D5FA8", before: { name: start.name }, pictures: { app: expect.stringContaining("/brand/app") } });
    const b = await (await api.request("/api/brand")).json() as any;
    expect([b.title, b.titleEn, b.accent, b.letters.map((l: any) => l.family)]).toEqual(["হিসাব ঘর, কারখানার খাতা", "Hisab Ghor", "#7FB8F0", ["Inter", "Baloo Da 2"]]);
    expect(await (await api.request("/app.webmanifest")).json()).toMatchObject({ name: "হিসাব ঘর, কারখানার খাতা", icons: [{ src: b.app }, {}] });
    expect(await (await api.request("/mark/1d5fa8-7fb8f0.svg")).text()).toContain("হি</text>");
    // আমাদের অ্যাডমিনে রং বদলালে টাইটেল ও ফন্ট থাকে, আগের রঙে আঁকা আইকন যায়
    await ok(admin("PUT", "/brand", { name: "হিসাব ঘর", nameEn: "Hisab Ghor", color: "#1F6B45" }));
    expect((await site("")).body).toMatchObject({ title: "হিসাব ঘর, কারখানার খাতা", font: "baloo", pictures: { app: null } });
    expect((await site("/back")).body.main).toBe("#1D5FA8"); expect((await site("/back")).body.main).toBe("#1F6B45");
    await savePlatformSetting("brand", start, "test");
  });
  it("হাতে প্যাকেজ, সাপোর্টের অনুমতি, শুধু দেখা", async () => {
    const f = await factory();
    await ok(admin("POST", `/factories/${f.id}/grant`, { package: "cloud", workers: 30, days: 10, reason: "মেলার অফার" }));
    expect((await ok(f.owner("GET", "/api/me"))).package).toMatchObject({ kind: "cloud", workerLimit: 30 });
    const s = (await admin("POST", `/factories/${f.id}/support`, { reason: "স্লিপ বোঝা যাচ্ছে না" })).body;
    expect((await admin("POST", `/factories/${f.id}/open`)).status).toBe(403);
    await ok(f.owner("POST", "/api/support-access", { id: s.id, ok: true }));
    await ok(admin("POST", `/factories/${f.id}/open`));
    const n = await newSession({ factoryId: f.id, client: "web", kind: "support", days: 1 }), sup = caller(n.token, "web");
    expect((await sup("GET", "/api/workers")).status).toBe(200);
    expect((await sup("POST", "/api/units", { name: "x" })).body.error.code).toBe("VIEW_ONLY");
    expect((await admin("GET", `/factories/${f.id}`)).body.events[0].detail.reason).toBe("মেলার অফার");
    expect((await admin("GET", "/report")).status).toBe(200); expect((await admin("GET", "/factories?idle=1")).status).toBe(200); expect((await admin("GET", "/messages")).status).toBe(200);
    expect((await api.request("/api/admin/factories")).status).toBe(401);
  });
  it("GeckoX: প্রথম সেটআপ, প্যাকেজ বদল, account মোছা", async () => {
    const user = 9_000_000 + Math.floor(Math.random() * 900_000), access = hub.access("mobile", { trial: true });
    const s1 = await (await post("/site/setup", { user, locale: "bn", access })).json() as any;
    expect(s1.ready).toBe(false); expect(s1.fields[0].options).toHaveLength(10);
    expect((await post("/site/setup/save", { user, access, answers: { company: "", kind: "shoe" } })).status).toBe(422);
    for (let i = 0; i < 2; i++) expect((await post("/site/setup/save", { user, access, answers: { company: "আল আমিন সুজ", kind: "shoe" } })).status).toBe(200);
    expect(await (await post("/site/setup", { user, access })).json()).toEqual({ ready: true });
    expect((await api.request("/site/setup", { method: "POST", body: "{}" })).status).toBe(401);
    const face = await (await post("/site/face", {})).json() as any; expect([face.name_en, face.pictures.light === null || face.pictures.light.startsWith("http"), face.colours.main]).toEqual([expect.any(String), true, expect.stringMatching(/^#[0-9a-f]{6}$/i)]);
    expect((await api.request("/site/face", { method: "POST", body: "{}" })).status).toBe(401);
    const f = await db.platform.factory.findUniqueOrThrow({ where: { ownerExternalId: String(user) } });
    expect((await db.platform.subscription.findUniqueOrThrow({ where: { factoryId: f.id } })).package).toBe("both"); // ট্রায়ালে দুটোই
    await applyAccess(f.id, hub.access("cloud") as any);
    expect((await db.platform.subscription.findUniqueOrThrow({ where: { factoryId: f.id } })).package).toBe("cloud");
  });
  it("কেনার দিনের দাম ধরে রাখা হয়: পরে ছক বদলালেও বাড়ানোর অঙ্ক একই", async () => {
    await ok(admin("PUT", "/prices", { rows: cells("500", "500", "800") }));
    const f = await factory(); await db.platform.subscription.update({ where: { factoryId: f.id }, data: { source: "geckox" } });
    await applyAccess(f.id, hub.access("mobile", { workers: 25, startDaysAgo: 15 }) as any);
    const price = async () => Number((await db.platform.subscription.findUniqueOrThrow({ where: { factoryId: f.id } })).price);
    expect(await price()).toBe(taka("500"));
    await ok(admin("PUT", "/prices", { rows: cells("450", "450", "800") })); await applyAccess(f.id, hub.access("mobile", { workers: 25, startDaysAgo: 15 }) as any);
    expect(await price()).toBe(taka("500"));
    expect((await quote(f.id, { package: "both", workersUpTo: 25, termMonths: 1 }, ago(0))).pay).toBe(taka("150"));
    const g = await factory({ pack: "mobile" });
    expect((await g.owner("POST", "/api/account/delete", { name: "ভুল" })).status).toBe(422);
    await ok(g.owner("POST", "/api/account/delete", { name: "টেস্ট কারখানা" })); // "মোবাইল" প্যাকেজেও ওয়েব থেকে
    expect((await g.owner("GET", "/api/me")).status).toBe(401);
    await db.platform.factory.update({ where: { id: g.id }, data: { purgeAt: new Date(Date.now() - 1000) } });
    const { cleanup } = await import("../src/lib/jobs.ts"); await cleanup();
    expect(await db.platform.factory.count({ where: { id: g.id } })).toBe(0);
  });
});
