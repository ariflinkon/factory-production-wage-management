import { z } from "zod";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { contrast, dhaka, addDays, PACKAGES } from "@k/core";
import { api, bad, clientIp, Fail, limit, notFound, parse, readJson, route, subscriptionOf, zDate, zId, zMoney } from "../lib/http.ts";
import { db } from "../lib/db.ts";
import { hash } from "../lib/crypto.ts";
import { cookie, newSession } from "../lib/session.ts";
import { devicesAfter, fromHub, plansUrl } from "../lib/geckox.ts";
import { platformSetting, publicBrand, savePlatformSetting } from "../lib/platform.ts";
import { CHANNELS, configured, openChannels, sendMessage } from "../lib/channels.ts";
import { activePrices, quote, savePrices } from "../lib/plans.ts";
import { decodeUpload, getRaw, putRaw } from "../lib/files.ts";
import { TEMPLATES } from "../lib/templates.ts";
import { DEFAULT_LAW } from "@k/core";

interface A<B> { by: string; name: string; body: B; q: Record<string, string>; p: Record<string, string>; c: Context; log(action: string, factoryId?: string | null, detail?: object): Promise<unknown> }
function admin<B = any>(method: "get" | "post" | "put" | "delete", path: string, body: z.ZodType<B> | null, run: (a: A<B>) => Promise<unknown>) {
  api[method]("/api/admin" + path, async (c) => {
    const t = getCookie(c, "ka"), s = t ? await db.platform.session.findUnique({ where: { tokenHash: hash(t) } }) : null;
    if (!s || s.kind !== "admin" || s.revokedAt || s.expiresAt < new Date()) throw new Fail(401, "ADMIN_SIGN_IN", "অ্যাডমিন হিসেবে ঢুকুন।", "Sign in as admin.");
    if (method !== "get" && c.req.header("x-k") !== "1") throw new Fail(403, "CSRF", "পেজটি নতুন করে খুলুন।", "Reload the page.");
    const o = await db.platform.ownerAccount.findUniqueOrThrow({ where: { id: s.ownerId! } });
    if (!o.isAdmin) throw new Fail(403, "NOT_ADMIN", "এই পেজ শুধু অ্যাডমিনের।", "Admins only.");
    const r = await run({ by: o.id, name: o.name, body: body ? parse(body, await readJson(c)) : ({} as B), q: c.req.query() as Record<string, string>, p: c.req.param() as Record<string, string>, c, log: (action, factoryId, detail = {}) => db.platform.platformAudit.create({ data: { by: o.name, action, factoryId, detail } }) });
    if (r instanceof Response) return r;
    c.header("Cache-Control", "no-store");
    return c.json(JSON.parse(JSON.stringify(r ?? { ok: true })));
  });
}
admin("get", "/me", null, async (a) => ({ name: a.name, brand: await publicBrand() }));
api.post("/api/admin/logout", async (c) => { const t = getCookie(c, "ka"); if (t) await db.platform.session.updateMany({ where: { tokenHash: hash(t) }, data: { revokedAt: new Date() } }); cookie(c, "ka", "", 0); return c.json({ ok: true }); });

/** ---------- দাম ও কুপন ---------- */
const zCell = z.object({ package: z.enum(["mobile", "cloud", "both"]), workersUpTo: z.number().int().min(1).max(5000), termMonths: z.union([z.literal(1), z.literal(6), z.literal(12)]), price: zMoney.min(1, "দাম শূন্যের বেশি দিন।") });
admin("get", "/prices", null, async () => ({ rows: await activePrices(), history: await db.platform.priceRow.groupBy({ by: ["version"], _min: { createdAt: true }, orderBy: { version: "desc" }, take: 10 }) }));
admin("put", "/prices", z.object({ rows: z.array(zCell).max(200), confirm: z.boolean().default(false) }), (a) => savePrices(a.body.rows, a.name, a.body.confirm));
const zCoupon = z.object({ code: z.string().trim().min(3).max(20).transform((s) => s.toUpperCase()), percent: z.number().int().min(0).max(90).default(0), amount: zMoney.default(0), validTo: zDate.nullish(), maxUses: z.number().int().min(1).nullish(), active: z.boolean().default(true) });
admin("get", "/coupons", null, () => db.platform.coupon.findMany({ orderBy: { createdAt: "desc" } }));
admin("post", "/coupons", zCoupon, async (a) => { if (!!a.body.percent === !!a.body.amount) throw bad("শতাংশ অথবা টাকা, একটি দিন।", "Give either a percent or an amount."); const r = await db.platform.coupon.upsert({ where: { code: a.body.code }, create: a.body, update: a.body }); await a.log("coupon", null, { code: r.code }); return r; });

/** ---------- ব্র্যান্ড ---------- */
const PICS = ["logoLight", "logoDark", "icon", "favicon"] as const;
const zPic = z.string().max(1_500_000).nullish();
admin("get", "/brand", null, async () => ({ ...(await publicBrand()), support: await platformSetting("support") }));
admin("put", "/brand", z.object({ name: z.string().trim().min(2, "নাম লিখুন।").max(60), nameEn: z.string().trim().min(2).max(60), color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "রং #C2480A এভাবে দিন।"), logoLight: zPic, logoDark: zPic, icon: zPic, favicon: zPic, whatsapp: z.string().max(20).nullish() }), async (a) => {
  // বাটনে সাদা লেখা ও হালকা জমিনে রঙিন লেখা, দুটোই পড়া যেতে হবে (WCAG AA ৪.৫)
  const worst = Math.min(contrast(a.body.color, "#FFFFFF"), contrast(a.body.color, "#F4F5F6"));
  if (worst < 4.5) throw bad(`এই রঙে সাদা লেখা পড়া যায় না (contrast ${worst.toFixed(1)}, লাগবে ৪.৫)। আরও গাঢ় রং দিন।`, `Contrast is ${worst.toFixed(1)}; at least 4.5 is needed. Pick a darker colour.`, "CONTRAST");
  const old = await platformSetting("brand"), version = (old.version ?? 0) + 1, next: any = { ...old, name: a.body.name, nameEn: a.body.nameEn, color: a.body.color, version };
  for (const k of PICS) { const v = a.body[k]; if (v === null) next[k] = null; else if (v) { const up = decodeUpload(v, { max: 1_000_000 }); await putRaw(`platform/${k}-${version}`, up.bytes); next[k] = { path: `platform/${k}-${version}`, mime: up.mime }; } }
  await savePlatformSetting("brand", next, a.name);
  if (a.body.whatsapp !== undefined) await savePlatformSetting("support", { whatsapp: a.body.whatsapp || null }, a.name);
  await a.log("brand", null, { name: a.body.name, color: a.body.color });
  return publicBrand();
});
api.get("/brand/:kind", async (c) => { const b = await platformSetting("brand"), k = c.req.param("kind"); if (!(PICS as readonly string[]).includes(k) || !b[k]) return c.notFound(); return new Response(new Uint8Array(await getRaw(b[k].path)), { headers: { "Content-Type": b[k].mime, "Cache-Control": "public, max-age=31536000, immutable" } }); });

/** ---------- সুইচ: চ্যানেল, AI, ফিচার, pixel ---------- */
const zCh = z.object({ on: z.boolean(), packages: z.array(z.enum(["mobile", "cloud", "both"])), quota: z.number().int().min(0).max(1_000_000) });
admin("get", "/switches", null, async () => ({ channels: await platformSetting("channels"), configured: Object.fromEntries(CHANNELS.map((k) => [k, configured(k)])), share: await platformSetting("share"), ai: { ...(await platformSetting("ai")), configured: !!process.env.AI_API_KEY }, modules: await platformSetting("modules"), pixel: await platformSetting("pixel"), push: { configured: !!process.env.FCM_SERVICE_ACCOUNT }, errors: { configured: !!process.env.SENTRY_DSN } }));
admin("put", "/switches", z.object({ channels: z.object({ whatsapp: zCh, sms: zCh, email: zCh }).optional(), share: z.object({ on: z.boolean() }).optional(), ai: z.object({ on: z.boolean() }).optional(), modules: z.record(z.string(), z.boolean()).optional(), pixel: z.object({ metaId: z.string().regex(/^\d{5,20}$/, "Pixel ID শুধু সংখ্যা।").nullable() }).optional() }), async (a) => {
  for (const c of CHANNELS) if (a.body.channels?.[c].on && !configured(c)) throw bad("এই চ্যানেলের gateway সেট করা হয়নি। আগে সার্ভারে key দিন।", "The gateway for this channel is not set up.", "NOT_SET");
  if (a.body.ai?.on && !process.env.AI_API_KEY) throw bad("AI-এর key সেট করা হয়নি।", "The AI key is not set.", "NOT_SET");
  for (const [k, v] of Object.entries(a.body)) if (v) await savePlatformSetting(k, v, a.name);
  await a.log("switches", null, a.body);
});
admin("get", "/health", null, async () => (await import("../lib/jobs.ts")).health());
admin("get", "/messages", null, async () => db.platform.$queryRaw`SELECT * FROM message_usage(${dhaka(Date.now()).date.slice(0, 7)})`);

/** ---------- কারখানা ---------- */
admin("get", "/factories", null, async (a) => {
  const today = dhaka(Date.now()).date, use = new Map((await db.platform.$queryRaw<any[]>`SELECT * FROM factory_usage(${today.slice(0, 7) + "-01"}, ${today})`).map((u) => [u.factoryId, u]));
  const subs = new Map((await db.platform.subscription.findMany()).map((s) => [s.factoryId, s]));
  let list = (await db.platform.factory.findMany({ orderBy: { createdAt: "desc" }, take: 2000 })).map((f) => ({ id: f.id, name: f.name, kind: f.kind, isDemo: f.isDemo, createdAt: f.createdAt, lastSeenAt: f.lastSeenAt, deletedAt: f.deletedAt, sub: subs.get(f.id), activeWorkers: Number(use.get(f.id)?.activeWorkers ?? 0), lastEntry: use.get(f.id)?.lastEntry }));
  if (a.q.idle) list = list.filter((f) => !f.deletedAt && !f.isDemo && (!f.lastSeenAt || Date.now() - f.lastSeenAt.getTime() > 7 * 86_400_000));
  return list;
});
admin("get", "/factories/:id", null, async (a) => {
  const f = await db.platform.factory.findUnique({ where: { id: a.p.id! } }); if (!f) throw notFound();
  return { id: f.id, name: f.name, kind: f.kind, createdAt: f.createdAt, lastSeenAt: f.lastSeenAt, deletedAt: f.deletedAt, purgeAt: f.purgeAt, sub: await db.platform.subscription.findUnique({ where: { factoryId: f.id } }), events: await db.platform.subscriptionEvent.findMany({ where: { factoryId: f.id }, orderBy: { createdAt: "desc" }, take: 50 }), support: await db.platform.supportAccess.findMany({ where: { factoryId: f.id }, orderBy: { createdAt: "desc" }, take: 10 }), usage: await db.platform.$queryRaw`SELECT * FROM client_usage(${f.id}::uuid)` };
});
admin("post", "/factories/:id/grant", z.object({ package: z.enum(["mobile", "cloud", "both"]), workers: z.number().int().min(1).max(5000), days: z.number().int().min(1).max(730), reason: z.string().trim().min(3, "কারণ লিখুন।").max(200), features: z.array(z.string()).default([]) }), async (a) => {
  const id = a.p.id!, b = a.body, old = await db.platform.subscription.findUnique({ where: { factoryId: id } });
  if (!(await db.platform.factory.count({ where: { id } }))) throw notFound();
  const data = { source: "manual", package: b.package, trial: false, workerLimit: b.workers, features: b.features, startsAt: new Date(), endsAt: new Date(Date.now() + b.days * 86_400_000), status: "active", price: 0 };
  await db.platform.subscription.upsert({ where: { factoryId: id }, create: { factoryId: id, ...data }, update: data });
  await db.platform.subscriptionEvent.create({ data: { factoryId: id, kind: "manual", fromPackage: old?.package, toPackage: b.package, by: a.name, detail: { days: b.days, reason: b.reason, workers: b.workers } } });
  await devicesAfter(id, b.package); await a.log("grant", id, b);
});
admin("post", "/factories/:id/support", z.object({ reason: z.string().trim().min(3, "কারণ লিখুন।").max(200) }), async (a) => { const r = await db.platform.supportAccess.create({ data: { factoryId: a.p.id!, askedBy: a.name, reason: a.body.reason } }); await a.log("ask_support", a.p.id, a.body); return r; });
/** মালিক অনুমতি দিলে ২৪ ঘণ্টা, শুধু দেখা */
admin("post", "/factories/:id/open", null, async (a) => {
  const s = await db.platform.supportAccess.findFirst({ where: { factoryId: a.p.id!, status: "allowed", expiresAt: { gt: new Date() } } });
  if (!s) throw new Fail(403, "SUPPORT_NOT_ALLOWED", "মালিক এখনো অনুমতি দেননি।", "The owner has not allowed this yet.");
  const n = await newSession({ factoryId: a.p.id!, client: "web", kind: "support", days: 1 });
  cookie(a.c, "ks", n.token, 86_400); await a.log("open_support", a.p.id);
  await db.tenant(a.p.id!, (tx) => tx.auditLog.create({ data: { by: a.by, byName: "সাপোর্ট: " + a.name, role: "support", action: "open", entity: "SupportAccess", entityId: s.id } as any }));
});
admin("post", "/factories/:id/restore", null, async (a) => { await db.platform.factory.update({ where: { id: a.p.id! }, data: { deletedAt: null, purgeAt: null } }); await a.log("restore", a.p.id); });
admin("get", "/report", null, async () => {
  const [subs, ev, fs] = await Promise.all([db.platform.subscription.findMany(), db.platform.subscriptionEvent.findMany(), db.platform.factory.findMany({ where: { isDemo: false } })]);
  const real = new Set(fs.map((f) => f.id)), S = subs.filter((s) => real.has(s.factoryId)), E = ev.filter((e) => real.has(e.factoryId)), paid = S.filter((s) => !s.trial && s.source !== "manual");
  const bought = new Set(E.filter((e) => e.kind === "bought").map((e) => e.factoryId)), tried = new Set(E.filter((e) => e.kind === "start" || e.kind === "bought").map((e) => e.factoryId)), one = new Set(E.filter((e) => ["mobile", "cloud"].includes(e.toPackage ?? "")).map((e) => e.factoryId)), up = new Set(E.filter((e) => ["mobile", "cloud"].includes(e.fromPackage ?? "") && e.toPackage === "both").map((e) => e.factoryId));
  const month = (d: Date) => dhaka(d.getTime()).date.slice(0, 7);
  return { factories: fs.length, trials: S.filter((s) => s.trial).length, packages: PACKAGES.map((p) => ({ package: p, active: paid.filter((s) => s.package === p && s.endsAt > new Date()).length, income: E.filter((e) => e.toPackage === p).reduce((n, e) => n + Number(e.amount), 0) })), trialToPaid: { tried: tried.size, bought: bought.size }, oneToBoth: { one: one.size, up: up.size }, idle: fs.filter((f) => !f.deletedAt && (!f.lastSeenAt || Date.now() - f.lastSeenAt.getTime() > 7 * 86_400_000)).length, months: [...Map.groupBy(fs, (f) => month(f.createdAt))].map(([m, l]) => ({ month: m, count: l.length })).sort((x, y) => (x.month < y.month ? -1 : 1)).slice(-12), visits: await db.platform.siteEvent.groupBy({ by: ["day", "kind"], _count: true, where: { day: { gte: addDays(dhaka(Date.now()).date, -30) } } }) };
});
admin("get", "/log", null, () => db.platform.platformAudit.findMany({ orderBy: { createdAt: "desc" }, take: 300 }));

/** ---------- ঘোষণা, টেমপ্লেট, আইন, ন্যূনতম মজুরি ---------- */
admin("get", "/announcements", null, () => db.platform.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 50 }));
admin("post", "/announcements", z.object({ id: zId.optional(), title: z.string().trim().min(2, "শিরোনাম লিখুন।").max(100), body: z.string().trim().min(2, "লেখা দিন।").max(600), from: zDate, to: zDate, active: z.boolean().default(true) }), async (a) => { const { id, ...d } = a.body; await a.log("announcement", null, { title: d.title }); return id ? db.platform.announcement.update({ where: { id }, data: d }) : db.platform.announcement.create({ data: d }); });
const zTemplate = z.object({ kind: z.string().regex(/^[a-z_]{3,30}$/), name: z.string().trim().min(1).max(60), nameEn: z.string().trim().min(1).max(60), active: z.boolean().default(true), sort: z.number().int().default(0), data: z.object({ unit: z.string().trim().min(1).max(20), steps: z.array(z.tuple([z.string().trim().min(1).max(60), z.string().max(60)])).min(1).max(30), products: z.array(z.object({ name: z.string().trim().min(1).max(80), nameEn: z.string().max(80), steps: z.array(z.string()).min(1), sizes: z.array(z.string()).optional() })).max(20) }) });
async function seedTemplates() { if (!(await db.platform.factoryTemplate.count())) await db.platform.factoryTemplate.createMany({ data: Object.entries(TEMPLATES).map(([kind, t], sort) => ({ kind, name: t.name, nameEn: t.nameEn, data: t.data as any, sort })), skipDuplicates: true }); }
admin("get", "/templates", null, async () => { await seedTemplates(); return db.platform.factoryTemplate.findMany({ orderBy: { sort: "asc" } }); });
admin("put", "/templates", zTemplate, async (a) => { const t = a.body, names = new Set(t.data.steps.map((s) => s[0])); if (t.data.products.some((p) => p.steps.some((s) => !names.has(s)))) throw bad("পণ্যের একটি ধাপ ধাপের তালিকায় নেই।", "A product uses a step that is not in the list."); await seedTemplates(); const r = await db.platform.factoryTemplate.upsert({ where: { kind: t.kind }, create: t as any, update: t as any }); await a.log("template", null, { kind: t.kind }); return r; });
admin("get", "/law", null, async () => ({ base: DEFAULT_LAW, versions: await db.platform.lawVersion.findMany({ orderBy: [{ from: "desc" }, { createdAt: "desc" }] }), minimum: await db.platform.minimumWage.findMany({ orderBy: [{ sector: "asc" }, { grade: "asc" }, { from: "desc" }] }) }));
admin("post", "/law", z.object({ from: zDate, source: z.string().trim().min(5, "আইনের সূত্র লিখুন।").max(300), note: z.string().max(500).nullish(), data: z.record(z.string(), z.any()) }), async (a) => { for (const [k, v] of Object.entries(a.body.data)) if (!(k in DEFAULT_LAW) || typeof v !== typeof (DEFAULT_LAW as any)[k] || (typeof v === "number" && v < 0)) throw bad(`"${k}" ঘরের মান ঠিক নয়।`, `The value of ${k} is not valid.`); await a.log("law", null, a.body); return db.platform.lawVersion.create({ data: a.body as any }); });
admin("post", "/minimum-wage", z.object({ sector: z.string().trim().min(2, "খাত লিখুন।").max(60), grade: z.string().trim().max(20).default(""), from: zDate, monthly: zMoney.min(1, "মাসিক টাকা লিখুন।"), source: z.string().trim().min(5, "প্রজ্ঞাপনের সূত্র লিখুন।").max(300) }), async (a) => { await a.log("minimum_wage", null, a.body); return db.platform.minimumWage.create({ data: a.body }); });
admin("delete", "/minimum-wage/:id", null, async (a) => { await db.platform.minimumWage.delete({ where: { id: a.p.id! } }); await a.log("minimum_wage_delete", null, { id: a.p.id }); });

/** ---------- কাস্টমারের প্যাকেজ পেজ (সব প্যাকেজে, ওয়েবে) ---------- */
api.get("/api/plans", async (c) => { c.header("Cache-Control", "public, max-age=60"); return c.json({ rows: (await activePrices()).map(({ id: _i, version: _v, ...r }) => r), pixel: (await platformSetting("pixel")).metaId, support: await platformSetting("support"), brand: await publicBrand() }); });
const zWant = z.object({ package: z.enum(["mobile", "cloud", "both"]), workersUpTo: z.number().int(), termMonths: z.number().int(), coupon: z.string().max(20).optional() });
const webOwner = (client: string) => { if (client !== "web") throw notFound(); };
route("get", "/api/package", { perm: "settings.write", anyClient: true, readonlyOk: true }, async (x) => {
  webOwner(x.me.client);
  const s = await subscriptionOf(x.me.factoryId), [u] = await db.platform.$queryRaw<any[]>`SELECT * FROM factory_usage(${x.today.slice(0, 7) + "-01"}, ${x.today}) WHERE "factoryId" = ${x.me.factoryId}::uuid`;
  return { package: s.package, trial: s.trial, state: s.state, startsAt: s.startsAt, endsAt: s.endsAt, termMonths: s.termMonths, workerLimit: s.workerLimit, nextPackage: s.nextPackage, overLimitSince: s.overLimitSince, activeWorkers: Number(u?.activeWorkers ?? 0), usage: (await db.platform.$queryRaw<any[]>`SELECT * FROM client_usage(${x.me.factoryId}::uuid)`).map((r) => ({ client: r.client, actions: Number(r.actions) })), rows: (await activePrices()).map(({ id: _i, version: _v, ...r }) => r), plansUrl: plansUrl(), pending: (await db.platform.device.findMany({ where: { factoryId: x.me.factoryId, client: "app", pendingCount: { gt: 0 } } })).reduce((n, d) => n + d.pendingCount, 0) };
});
route("post", "/api/package/quote", { perm: "settings.write", anyClient: true, readonlyOk: true, body: zWant }, async (x) => { webOwner(x.me.client); return { ...(await quote(x.me.factoryId, x.body, x.today)), url: `${plansUrl()}?plan=${x.body.package}-${x.body.workersUpTo}&months=${x.body.termMonths}${x.body.coupon ? `&coupon=${encodeURIComponent(x.body.coupon)}` : ""}` }; });
/** কমানো: পরের নবায়ন থেকে */
route("post", "/api/package/later", { perm: "settings.write", anyClient: true, readonlyOk: true, body: z.object({ package: z.enum(["mobile", "cloud", "both"]).nullable() }) }, async (x) => { webOwner(x.me.client); await db.platform.subscription.update({ where: { factoryId: x.me.factoryId }, data: { nextPackage: x.body.package } }); await x.audit("package_later", "Subscription", null, null, x.body); });
/** GeckoX আমাদের ছকের দাম পড়ে; দামের একটিই জায়গা থাকে */
api.post("/site/plans", async (c) => { await fromHub(c); return c.json({ rows: await activePrices() }); });
api.post("/site/quote", async (c) => { const d = parse(z.object({ user: z.number() }).extend(zWant.shape), await fromHub(c)), f = await db.platform.factory.findUnique({ where: { ownerExternalId: String(d.user) } }); if (!f) return c.json({ error: "NO_FACTORY" }, 404); return c.json(await quote(f.id, d, dhaka(Date.now()).date)); });

/** ---------- অটো বার্তা: বন্ধ থাকলে 404 ---------- */
route("post", "/api/messages", { perm: "wage.pay", body: z.object({ channel: z.enum(CHANNELS), to: z.string().max(120), body: z.string().trim().min(1).max(600) }) }, async (x) => sendMessage(x.db, (await subscriptionOf(x.me.factoryId)).package, x.body.channel, x.body.to, x.body.body));
/** পাবলিক পেজের গণনা: কোনো পরিচয় বা IP রাখা হয় না */
api.post("/api/visit", async (c) => { await limit("visit|" + clientIp(c), 30, 3600); const b = parse(z.object({ kind: z.enum(["view", "demo", "buy"]) }), await readJson(c)); await db.platform.siteEvent.create({ data: { kind: b.kind, day: dhaka(Date.now()).date } }); return c.json({ ok: true }); });
export { openChannels };
