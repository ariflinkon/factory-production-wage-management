import { z } from "zod";
import { getCookie } from "hono/cookie";
import type { Context } from "hono";
import { dhaka } from "@k/core";
import { api, clientIp, Fail, findSession, limit, parse, readJson, route, loadMe, zId, hasFeature, notFound } from "../lib/http.ts";
import { db } from "../lib/db.ts";
import { config } from "../lib/config.ts";
import { checkPin, hash, hashPin, same, token } from "../lib/crypto.ts";
import { applyAccess, openUrl, plansUrl, redeem, refreshAccess, startUrl } from "../lib/geckox.ts";
import { cookie, newSession, ticket, useTicket } from "../lib/session.ts";
import { settingsOf } from "../lib/setup.ts";
import { publicBrand, platformSetting } from "../lib/platform.ts";
import { aiReady } from "../lib/ai.ts";
import { PERMS, can } from "@k/core";
import { openChannels } from "../lib/channels.ts";

/** ---------- মালিক: GeckoX login। অ্যাপে system browser-এ খোলে, তারপর PKCE দিয়ে ফেরে ---------- */
api.get("/login", async (c) => {
  const q = c.req.query(), client = q.client === "app" ? "app" : "web", area = q.area === "admin" ? "admin" : "app";
  if (client === "app" && !/^[A-Za-z0-9_-]{43}$/.test(q.challenge ?? "")) throw new Fail(400, "BAD_LINK", "অ্যাপ থেকে আবার চেষ্টা করুন।", "Try again from the app.");
  const state = token(32).replace(/[-_]/g, "x").slice(0, 40);
  cookie(c, "kst", Buffer.from(JSON.stringify({ state, client, challenge: q.challenge })).toString("base64url"), 900, "Lax");
  return c.redirect(openUrl(state, area));
});
api.get("/sso", async (c) => {
  await limit("sso|" + clientIp(c), 30, 300);
  const saved = JSON.parse(Buffer.from(getCookie(c, "kst") ?? "e30", "base64url").toString() || "{}");
  const { code, state } = c.req.query();
  if (!code || !state || !saved.state || !same(state, saved.state)) return c.redirect("/welcome?again=1");
  cookie(c, "kst", "", 0);
  const got = await redeem(code);
  const ext = String(got.user.id);
  const owner = await db.platform.ownerAccount.upsert({ where: { externalId: ext }, create: { externalId: ext, name: got.user.name, email: got.user.email, isAdmin: got.user.admin, locale: got.user.locale }, update: { name: got.user.name, email: got.user.email, isAdmin: got.user.admin, access: got.access as any, accessAt: new Date() } });
  if (got.area === "admin") {
    if (!got.user.admin) throw new Fail(403, "NOT_ADMIN", "এই পেজ শুধু অ্যাডমিনের।", "Admins only.");
    const s = await newSession({ ownerId: owner.id, client: "web", kind: "admin", days: 1, userAgent: c.req.header("user-agent") });
    cookie(c, "ka", s.token, 86_400);
    return c.redirect("/admin");
  }
  const f = await db.platform.factory.findUnique({ where: { ownerExternalId: ext } });
  if (!f || f.deletedAt) return c.redirect(startUrl());
  await applyAccess(f.id, got.access);
  const m = await db.tenant(f.id, (tx) => tx.member.findFirst({ where: { ownerId: owner.id, role: "owner" } }));
  if (!m) return c.redirect(startUrl());
  if (saved.client === "app") {
    const t = await ticket("app", { factoryId: f.id, memberId: m.id, ownerId: owner.id, challenge: saved.challenge }, 5);
    return c.redirect(`${config.appScheme}://auth?code=${t}`);
  }
  const s = await newSession({ factoryId: f.id, memberId: m.id, ownerId: owner.id, client: "web", userAgent: c.req.header("user-agent") });
  cookie(c, "ks", s.token, 30 * 86_400);
  return c.redirect("/");
});
api.post("/api/auth/app/exchange", async (c) => {
  await limit("exchange|" + clientIp(c), 20, 300);
  const b = parse(z.object({ code: z.string().max(100), verifier: z.string().min(43).max(128), device: z.string().max(80).default("ফোন") }), await readJson(c));
  const t = await useTicket("app", b.code);
  const challenge = Buffer.from(hash(b.verifier), "hex").toString("base64url");
  if (!t || !same(challenge, t.challenge)) throw new Fail(401, "SIGN_IN", "ঢোকার সময় শেষ। আবার চেষ্টা করুন।", "Sign-in expired. Try again.");
  const secret = token();
  const d = await db.platform.device.create({ data: { factoryId: t.factoryId, name: b.device, client: "app", secretHash: hash(secret), memberIds: [t.memberId], lastSeenAt: new Date() } });
  const s = await newSession({ factoryId: t.factoryId, memberId: t.memberId, ownerId: t.ownerId, client: "app", deviceId: d.id, days: 90, userAgent: c.req.header("user-agent") });
  return c.json({ token: s.token, device: secret });
});

/** ---------- কর্মচারী: মালিকের QR দিয়ে ফোন যুক্ত, তারপর PIN ---------- */
route("post", "/api/devices/pair", { perm: "staff.write", body: z.object({ client: z.enum(["app", "web"]), memberIds: z.array(zId).min(1, "কে এই ফোন চালাবে তা বাছুন।") }) }, async (x) => {
  const sub = await db.platform.subscription.findUnique({ where: { factoryId: x.me.factoryId } });
  if (sub && sub.package !== "both" && (sub.package === "mobile") !== (x.body.client === "app")) throw new Fail(403, "NOT_IN_PACKAGE", x.body.client === "app" ? "আপনার প্যাকেজে মোবাইল অ্যাপ নেই।" : "আপনার প্যাকেজে ওয়েব নেই।", "Not in your package.");
  if ((await x.db.member.count({ where: { id: { in: x.body.memberIds }, active: true, pinHash: { not: null } } })) !== x.body.memberIds.length) throw new Fail(422, "PIN_FIRST", "আগে প্রত্যেকের PIN বসান।", "Set a PIN for each person first.");
  const code = await ticket("pair", { factoryId: x.me.factoryId, client: x.body.client, memberIds: x.body.memberIds }, 15);
  await x.audit("pair", "Device", null, null, { client: x.body.client });
  return { code, url: `${config.appUrl}/join#${code}`, minutes: 15 };
});
api.post("/api/auth/join", async (c) => {
  await limit("join|" + clientIp(c), 20, 600);
  const b = parse(z.object({ code: z.string().max(100), client: z.enum(["app", "web"]), name: z.string().trim().max(80).default("ফোন") }), await readJson(c));
  const t = await useTicket("pair", b.code);
  if (!t) throw new Fail(401, "QR_ENDED", "এই QR-এর সময় শেষ। মালিককে নতুন QR দেখাতে বলুন।", "This QR has expired. Ask the owner for a new one.");
  if (t.client !== b.client) throw new Fail(422, "WRONG_PLACE", t.client === "app" ? "এই QR অ্যাপের জন্য। অ্যাপ খুলে স্ক্যান করুন।" : "এই QR ব্রাউজারের জন্য।", "This QR is for the other client.");
  const secret = token();
  await db.platform.device.create({ data: { factoryId: t.factoryId, name: b.name || "ফোন", client: b.client, secretHash: hash(secret), memberIds: t.memberIds, lastSeenAt: new Date() } });
  if (b.client === "web") cookie(c, "kd", secret, 365 * 86_400);
  return c.json({ device: b.client === "app" ? secret : null });
});
async function deviceOf(c: Context) {
  const secret = c.req.header("x-device") ?? getCookie(c, "kd");
  const d = secret ? await db.platform.device.findUnique({ where: { secretHash: hash(secret) } }) : null;
  if (!d) throw new Fail(401, "NO_DEVICE", "এই ফোন যুক্ত করা নেই। মালিকের QR স্ক্যান করুন।", "This phone is not linked. Scan the owner's QR.");
  if (d.status === "revoked") throw new Fail(401, "DEVICE_REVOKED", "এই ফোনের প্রবেশ মালিক বন্ধ করেছেন।", "The owner has turned this phone off.", { wipe: true });
  if ((d.client === "app") !== !!c.req.header("x-device")) throw new Fail(401, "NO_DEVICE", "এই ফোন যুক্ত করা নেই।", "This phone is not linked.");
  return d;
}
api.get("/api/auth/people", async (c) => {
  const d = await deviceOf(c);
  const f = await db.platform.factory.findUniqueOrThrow({ where: { id: d.factoryId } });
  const people = await db.tenant(d.factoryId, (tx) => tx.member.findMany({ where: { id: { in: d.memberIds as string[] }, active: true, pinHash: { not: null } }, select: { id: true, name: true, role: true } }));
  return c.json({ factory: f.name, people });
});
api.post("/api/auth/pin", async (c) => {
  await limit("pin|" + clientIp(c), 60, 900);
  const d = await deviceOf(c);
  const b = parse(z.object({ memberId: zId, pin: z.string().regex(/^\d{6}$/, "PIN ৬ সংখ্যার।") }), await readJson(c));
  if (!(d.memberIds as string[]).includes(b.memberId)) throw notFound();
  // গণনা আগে commit হয়, তারপর উত্তর; নইলে ভুলের সংখ্যা transaction-এর সঙ্গে ফিরে যেত
  const r = await db.tenant(d.factoryId, async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Member" WHERE "id" = ${b.memberId}::uuid AND "factoryId" = ${d.factoryId}::uuid FOR UPDATE`;
    const m = await tx.member.findUnique({ where: { id: b.memberId } });
    if (!m?.active || !m.pinHash) return { off: true as const };
    if (m.pinLockedUntil && m.pinLockedUntil > new Date()) return { locked: m.pinLockedUntil };
    if (await checkPin(b.pin, m.pinHash)) { await tx.member.update({ where: { id: m.id }, data: { pinFails: 0, pinLockedUntil: null } }); return { ok: m }; }
    const fails = m.pinFails + 1, lock = fails >= 5 ? new Date(Date.now() + 900_000) : null;
    await tx.member.update({ where: { id: m.id }, data: { pinFails: lock ? 0 : fails, pinLockedUntil: lock } });
    if (lock) await tx.auditLog.create({ data: { by: m.id, byName: m.name, role: m.role, action: "pin_locked", entity: "Member", entityId: m.id, client: d.client } as any });
    return lock ? { locked: lock } : { left: 5 - fails };
  });
  if ("ok" in r && r.ok) {
    const s = await newSession({ factoryId: d.factoryId, memberId: r.ok.id, client: d.client as "app" | "web", deviceId: d.id, days: 7, userAgent: c.req.header("user-agent") });
    if (d.client === "web") cookie(c, "ks", s.token, 7 * 86_400);
    return c.json({ token: d.client === "app" ? s.token : null, member: { id: r.ok.id, name: r.ok.name, role: r.ok.role } });
  }
  if ("locked" in r && r.locked) throw new Fail(423, "PIN_LOCKED", "৫ বার ভুল PIN। ১৫ মিনিট পর আবার চেষ্টা করুন, বা মালিককে PIN বদলাতে বলুন।", "Five wrong PINs. Try again in 15 minutes.", { until: r.locked });
  if ("off" in r) throw new Fail(401, "MEMBER_OFF", "আপনার প্রবেশ বন্ধ করা হয়েছে।", "Your access has been turned off.");
  throw new Fail(401, "WRONG_PIN", "PIN মেলেনি। আবার দিন।", "Wrong PIN. Try again.", { left: (r as { left: number }).left });
});
api.post("/api/auth/logout", async (c) => {
  try { const s = await findSession(c); await db.platform.session.update({ where: { id: s.id }, data: { revokedAt: new Date() } }); } catch { /* আগেই শেষ */ }
  cookie(c, "ks", "", 0);
  return c.json({ ok: true });
});

/** ---------- আমি কে, কী দেখতে পারি ---------- */
api.get("/api/me", async (c) => {
  const { me } = await loadMe(c, true);
  await refreshAccess(me.factoryId);
  const { sub } = await loadMe(c, true);
  const blocked = sub.package !== "both" && (sub.package === "mobile") !== (me.client === "app");
  const f = await db.platform.factory.update({ where: { id: me.factoryId }, data: me.support ? {} : { lastSeenAt: new Date() } });
  const support = await platformSetting("support");
  const data = blocked ? null : await db.tenant(me.factoryId, async (tx) => ({
    settings: await (async () => { const { weekStart, weekly, cashRound, vatOn, vatBp } = (await settingsOf(tx, me.factoryId)).wage; return { weekStart, weekly, ...(can(me.role, "rate.read", me.opt) ? { cashRound, vatOn, vatBp } : {}) }; })(),
    unread: await tx.notification.count({ where: { memberId: me.memberId, readAt: null } }),
    ask: me.role === "owner" ? await tx.supportAccess.findFirst({ where: { factoryId: me.factoryId, status: "asked" } }) : null,
    announcements: await tx.announcement.findMany({ where: { active: true, from: { lte: dhaka(Date.now()).date }, to: { gte: dhaka(Date.now()).date } } }),
  }));
  c.header("Cache-Control", "no-store");
  return c.json(JSON.parse(JSON.stringify({
    me: { id: me.memberId, name: me.name, role: me.role, client: me.client, teamIds: me.teamIds, workerId: me.workerId, support: me.support, perms: PERMS.filter((p) => can(me.role, p, me.opt)) },
    factory: { id: f.id, name: f.name, kind: f.kind, mode: f.mode, modules: f.modules, setupStep: f.setupStep, isDemo: f.isDemo, logo: !!f.logoFile, locale: f.locale },
    // অ্যাপের উত্তরে দাম বা কেনার লিংক নেই
    package: { kind: sub.package, blocked, trial: sub.trial, state: sub.state, endsAt: sub.endsAt, daysLeft: Math.ceil((sub.endsAt.getTime() - Date.now()) / 86_400_000), workerLimit: sub.workerLimit, features: ["production", "costing", "units"].filter((k) => hasFeature(sub.features, k)), ...(me.client === "web" && me.role === "owner" ? { plansUrl: plansUrl() } : {}), ...(sub.package !== "cloud" && !f.isDemo && config.appDownload ? { appUrl: `${config.appUrl}/app` } : {}) },
    brand: await publicBrand(), support, ...(await (async () => { const c = await openChannels(sub.package); return c.length ? { channels: c } : {}; })()), ...(!me.demo && (await aiReady()) ? { ai: true } : {}), ...data,
  })));
});
api.get("/api/brand", async (c) => { c.header("Cache-Control", "public, max-age=60"); return c.json(await publicBrand()); });

/** ---------- ফোন ও session ---------- */
route("get", "/api/devices", { perm: "staff.write" }, async (x) => ({
  devices: (await db.platform.device.findMany({ where: { factoryId: x.me.factoryId }, orderBy: { createdAt: "desc" } })).map(({ secretHash: _s, pushToken: _p, ...d }) => d),
  sessions: await db.platform.session.findMany({ where: { factoryId: x.me.factoryId, revokedAt: null, expiresAt: { gt: new Date() } }, select: { id: true, client: true, memberId: true, deviceId: true, lastSeenAt: true, kind: true }, orderBy: { lastSeenAt: "desc" }, take: 100 }),
  current: x.me.sessionId, currentDevice: x.me.deviceId,
}));
route("post", "/api/devices/:id/revoke", { perm: "staff.write", readonlyOk: true }, async (x) => {
  const d = await db.platform.device.updateMany({ where: { id: x.p.id!, factoryId: x.me.factoryId }, data: { status: "revoked" } });
  if (!d.count) throw notFound();
  await db.platform.session.updateMany({ where: { deviceId: x.p.id!, factoryId: x.me.factoryId }, data: { revokedAt: new Date() } });
  await x.audit("revoke", "Device", x.p.id!);
});
route("post", "/api/sessions/:id/revoke", { perm: "staff.write", readonlyOk: true }, async (x) => {
  await db.platform.session.updateMany({ where: { id: x.p.id!, factoryId: x.me.factoryId }, data: { revokedAt: new Date() } });
  await x.audit("revoke", "Session", x.p.id!);
});
/** বাতিল করা ফোন নিজের ডেটা মোছার পর জানায় */
api.post("/api/auth/wiped", async (c) => {
  const s = c.req.header("x-device");
  if (s) await db.platform.device.updateMany({ where: { secretHash: hash(s), status: "revoked" }, data: { wipedAt: new Date() } });
  return c.json({ ok: true });
});

/** ---------- কর্মচারীর তালিকা ---------- */
const zMember = z.object({ name: z.string().trim().min(1, "নাম লিখুন।").max(80), role: z.enum(["manager", "supervisor", "accountant", "storekeeper"]), teamIds: z.array(zId).default([]), pin: z.string().regex(/^\d{6}$/, "PIN ঠিক ৬ সংখ্যার হবে।").optional(), active: z.boolean().default(true) });
const weak = (pin: string) => /^(\d)\1{5}$/.test(pin) || "0123456789876543210".includes(pin);
route("get", "/api/staff", { perm: "staff.write" }, async (x) => (await x.db.member.findMany({ orderBy: { createdAt: "asc" } })).map((m) => ({ id: m.id, name: m.name, role: m.role, teamIds: m.teamIds, active: m.active, hasPin: !!m.pinHash, lockedUntil: m.pinLockedUntil, notify: m.notify })));
async function saveMember(x: any, id: string | null) {
  const { pin, ...b } = x.body as z.infer<typeof zMember>;
  if (!id && !pin) throw new Fail(422, "PIN", "৬ সংখ্যার PIN দিন।", "Give a 6-digit PIN.");
  if (pin && weak(pin)) throw new Fail(422, "PIN_WEAK", "এই PIN সহজে ধরা যায়। অন্য সংখ্যা দিন।", "This PIN is easy to guess. Use another.");
  const data = { ...b, ...(pin ? { pinHash: await hashPin(pin), pinFails: 0, pinLockedUntil: null } : {}) };
  const old = id ? await x.db.member.findUnique({ where: { id } }) : null;
  if (id && (!old || old.role === "owner")) throw notFound();
  const m = id ? await x.db.member.update({ where: { id }, data }) : await x.db.member.create({ data });
  if (id && (!b.active || pin)) await db.platform.session.updateMany({ where: { factoryId: x.me.factoryId, memberId: id }, data: { revokedAt: new Date() } });
  await x.audit(id ? "update" : "create", "Member", m.id, old && { name: old.name, role: old.role, active: old.active }, { ...b, pinChanged: !!pin });
  return { id: m.id };
}
route("post", "/api/staff", { perm: "staff.write", body: zMember }, (x) => saveMember(x, null));
route("put", "/api/staff/:id", { perm: "staff.write", body: zMember }, (x) => saveMember(x, x.p.id!));
