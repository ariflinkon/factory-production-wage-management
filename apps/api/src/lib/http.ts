import { randomUUID } from "node:crypto";
import { Hono, type Context } from "hono";
import { routePath } from "hono/route";
import { z } from "zod";
import { can, dhaka, packageAllows, scopeOf, subscriptionState, type ClientKind, type Options, type PackageKind, type Perm, type Role, bn as toBangla } from "@k/core";
import type { Tx } from "@k/db";
import { db } from "./db.ts";
import { config } from "./config.ts";
import { hash } from "./crypto.ts";

export class Fail extends Error {
  constructor(public status: 400 | 401 | 402 | 403 | 404 | 409 | 413 | 422 | 423 | 429 | 503, public code: string, public bn: string, public en: string, public data?: any) { super(code); this.bn = bnDigits(bn); if (Array.isArray(data?.confirm)) for (const w of data.confirm) if (w?.bn) w.bn = bnDigits(w.bn); }
}
/** বাংলা বার্তার সংখ্যা বাংলায়; কোড, তারিখের ধরন বা ইংরেজি শব্দের গায়ে লাগা সংখ্যা যেমন আছে তেমন */
export const bnDigits = (s: string) => s.replace(/(?<![A-Za-z0-9#_/-])\d[\d,.]*(?![A-Za-z0-9#_])/g, (m) => toBangla(m));
export const notFound = (bn = "এটি পাওয়া যায়নি। তালিকা থেকে আবার বাছুন।", en = "Not found. Pick it from the list again.") => new Fail(404, "NOT_FOUND", bn, en);
export const bad = (bn: string, en: string, code = "INVALID", data?: unknown) => new Fail(422, code, bn, en, data);
export const conflict = (bn: string, en: string, code = "CONFLICT", data?: unknown) => new Fail(409, code, bn, en, data);

export interface Me { sessionId: string; factoryId: string; memberId: string; name: string; role: Role; opt: Options; teamIds: string[]; workerId: string | null; client: ClientKind; deviceId: string | null; support: boolean; demo?: boolean }
export interface Ctx<B = any, Q = any> {
  db: Tx; me: Me; body: B; q: Q; p: Record<string, string>; c: Context; now: number; today: string; features: string[];
  can(perm: Perm): boolean; need(perm: Perm): void; scope(perm: Perm): "all" | "team" | null;
  audit(action: string, entity: string, entityId: string | null, before?: unknown, after?: unknown, self?: boolean): Promise<void>;
}
/** transaction শেষ হওয়ার পর চলে: PDF, ফাইল, push */
export class After { constructor(public run: () => Promise<Response | unknown>) {} }

interface Opts<B, Q> { perm?: Perm | Perm[]; body?: z.ZodType<B>; q?: z.ZodType<Q>; readonlyOk?: boolean; feature?: string; anyClient?: boolean; timeout?: number }
type Method = "get" | "post" | "put" | "patch" | "delete";

export const api = new Hono();

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const fields = Object.fromEntries(r.error.issues.map((i) => [i.path.join("."), i.message]));
  const own = r.error.issues.find((i) => /[ঀ-৿]/.test(i.message));
  throw new Fail(422, "INVALID", own?.message ?? "কিছু ঘর খালি বা ভুল আছে। লাল ঘরগুলো ঠিক করে আবার সেভ করুন।", "Some fields are empty or wrong. Fix the marked ones and save again.", { fields });
}
export async function readJson(c: Context): Promise<unknown> {
  const t = await c.req.text();
  if (!t) return {};
  try { return JSON.parse(t); } catch { throw new Fail(400, "BAD_JSON", "তথ্যটি পড়া যায়নি। আবার চেষ্টা করুন।", "The data could not be read. Try again."); }
}
export function clientIp(c: Context): string {
  return c.req.header("x-real-ip") ?? c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim() ?? (c.env as any)?.incoming?.socket?.remoteAddress ?? "local";
}
export async function limit(key: string, max: number, seconds: number): Promise<void> {
  const k = hash(key);
  const rows = await db.platform.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("id", "key", "count", "resetAt") VALUES (gen_random_uuid(), ${k}, 1, now() + make_interval(secs => ${seconds}))
    ON CONFLICT ("key") DO UPDATE SET "count" = CASE WHEN "RateLimit"."resetAt" < now() THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" < now() THEN EXCLUDED."resetAt" ELSE "RateLimit"."resetAt" END
    RETURNING "count"`;
  if (rows[0]!.count > max) throw new Fail(429, "TOO_MANY", "অল্প সময়ে অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার করুন।", "Too many tries. Wait a little and try again.");
}

/** ওয়েব: httpOnly cookie। অ্যাপ: Authorization header। কোন client তা session-এর সারিতে, User-Agent থেকে নয়। */
export function readToken(c: Context): string | null {
  const h = c.req.header("authorization");
  if (h?.startsWith("Bearer ")) return h.slice(7);
  const m = /(?:^|;\s*)ks=([\w-]+)/.exec(c.req.header("cookie") ?? "");
  if (!m) return null;
  if (!["GET", "HEAD"].includes(c.req.method) && c.req.header("x-k") !== "1") throw new Fail(403, "CSRF", "পেজটি নতুন করে খুলে আবার চেষ্টা করুন।", "Reload the page and try again.");
  return m[1]!;
}
export async function findSession(c: Context) {
  const t = readToken(c);
  const s = t ? await db.platform.session.findUnique({ where: { tokenHash: hash(t) } }) : null;
  if (!s || s.revokedAt || s.expiresAt.getTime() < Date.now()) throw new Fail(401, "SIGN_IN", "আবার ঢুকতে হবে।", "Please sign in again.");
  const viaHeader = !!c.req.header("authorization");
  if ((s.client === "app") !== viaHeader && s.kind !== "admin") throw new Fail(401, "SIGN_IN", "আবার ঢুকতে হবে।", "Please sign in again.");
  if (Date.now() - s.lastSeenAt.getTime() > 60_000) await db.platform.session.update({ where: { id: s.id }, data: { lastSeenAt: new Date() } });
  return s;
}
export async function subscriptionOf(factoryId: string) {
  const s = await db.platform.subscription.findUnique({ where: { factoryId } });
  if (!s) throw new Fail(402, "NO_PACKAGE", "এই কারখানার কোনো প্যাকেজ চালু নেই।", "This factory has no package.");
  const state = s.status === "suspended" ? "readonly" as const : subscriptionState(s.endsAt.getTime(), Date.now());
  return { ...s, package: s.package as PackageKind, features: s.features as string[], state };
}
export function checkClient(pack: PackageKind, client: ClientKind) {
  if (packageAllows(pack, client)) return;
  // অ্যাপের বার্তায় দাম বা কেনার লিংক থাকবে না (store policy)
  if (client === "app") throw new Fail(403, "PACKAGE_NO_APP", "আপনার প্যাকেজে মোবাইল অ্যাপ নেই।", "Your package does not include the mobile app.");
  throw new Fail(403, "PACKAGE_NO_WEB", "আপনার প্যাকেজে ওয়েব নেই। ওয়েবেও কাজ করতে প্যাকেজ বাড়ান।", "Your package does not include the web. Upgrade to work here too.", { upgrade: true });
}

export async function loadMe(c: Context, anyClient = false): Promise<{ me: Me; sub: Awaited<ReturnType<typeof subscriptionOf>> }> {
  const s = await findSession(c);
  if (!s.factoryId) throw new Fail(403, "NO_FACTORY", "আগে কারখানা বাছুন।", "Pick a factory first.");
  const sub = await subscriptionOf(s.factoryId);
  const client = s.client as ClientKind;
  if (!anyClient) checkClient(sub.package, client);
  const f = await db.platform.factory.findUnique({ where: { id: s.factoryId } });
  if (!f || f.deletedAt) throw new Fail(403, "NO_FACTORY", "এই কারখানা বন্ধ করা হয়েছে।", "This factory is closed.");
  const opt = ((f.settings as any).access ?? {}) as Options;
  if (s.kind === "support") {
    const a = await db.platform.supportAccess.findFirst({ where: { factoryId: s.factoryId, status: "allowed", expiresAt: { gt: new Date() } } });
    if (!a) throw new Fail(403, "SUPPORT_ENDED", "দেখার অনুমতির সময় শেষ।", "The viewing permission has ended.");
    return { sub, me: { sessionId: s.id, factoryId: s.factoryId, memberId: s.id, name: "সাপোর্ট", role: "owner", opt, teamIds: [], workerId: null, client, deviceId: null, support: true } };
  }
  if (s.deviceId) {
    const d = await db.platform.device.findUnique({ where: { id: s.deviceId } });
    if (!d || d.status === "revoked") throw new Fail(401, "DEVICE_REVOKED", "এই ফোনের প্রবেশ মালিক বন্ধ করেছেন।", "The owner has turned this phone off.", { wipe: true });
  }
  const m = await db.tenant(s.factoryId, (tx) => tx.member.findUnique({ where: { id: s.memberId! } }));
  if (!m || !m.active) throw new Fail(401, "MEMBER_OFF", "আপনার প্রবেশ বন্ধ করা হয়েছে।", "Your access has been turned off.", { wipe: true });
  return { sub, me: { sessionId: s.id, factoryId: s.factoryId, memberId: m.id, name: m.name, role: m.role as Role, opt, teamIds: m.teamIds as string[], workerId: m.workerId, client, deviceId: s.deviceId, support: false, demo: s.kind === "demo" } };
}

export function makeCtx(tx: Tx, me: Me, c: Context, features: string[], over: Partial<Ctx> = {}): Ctx {
  const now = Date.now();
  return {
    db: tx, me, c, now, today: dhaka(now).date, features, body: {}, q: {}, p: {},
    can: (p) => can(me.role, p, me.opt), scope: (p) => scopeOf(me.role, p, me.opt),
    need(p) { if (!can(me.role, p, me.opt)) throw new Fail(403, "NOT_ALLOWED", "এই কাজের অনুমতি আপনার নেই। মালিককে বলুন।", "You are not allowed to do this. Ask the owner."); },
    async audit(action, entity, entityId, before, after, self = false) {
      await tx.auditLog.create({ data: { by: me.memberId, byName: me.name, role: me.role, action, entity, entityId, before: before as any, after: after as any, selfApproved: self, client: me.client } as any });
    },
    ...over,
  };
}
/** সবার জন্য খোলা ডেমোতে বাইরে যায়, ফাইল নেয় বা প্রবেশ বদলায় এমন কাজ বন্ধ */
const DEMO_NO = /^\/api\/(staff|devices|sessions|share|import|account|support-access|messages|export|settings|package|tv|ai)|\/(link|documents|erase)$/;
const J = (v: unknown) => JSON.parse(JSON.stringify(v ?? { ok: true }));

export function route<B = any, Q = any>(method: Method, path: string, o: Opts<B, Q>, run: (x: Ctx<B, Q>) => Promise<unknown>) {
  api[method](path, async (c) => {
    const { me, sub } = await loadMe(c, o.anyClient);
    const write = method !== "get";
    if (write && me.support) throw new Fail(403, "VIEW_ONLY", "সাপোর্ট শুধু দেখতে পারে।", "Support can only view.");
    if (me.demo && DEMO_NO.test(path) && (write || path.includes("export"))) throw new Fail(403, "DEMO", "ডেমোতে এটি বন্ধ। নিজের কারখানায় সবই চলবে।", "This is off in the demo. It works in your own factory.");
    if (write && !o.readonlyOk && sub.state === "readonly") throw new Fail(402, "PACKAGE_ENDED", me.client === "app" ? "প্যাকেজের মেয়াদ শেষ। পুরোনো হিসাব দেখা যাবে, নতুন লেখা বন্ধ।" : "প্যাকেজের মেয়াদ শেষ। পুরোনো হিসাব দেখা ও নামানো যাবে; নতুন লিখতে নবায়ন করুন।", "Your package has ended. You can view and export; renew to add new entries.");
    if (o.feature && !hasFeature(sub.features, o.feature)) throw new Fail(403, "NOT_IN_PLAN", "এই সুবিধা আপনার প্যাকেজে নেই।", "This is not part of your package.");
    const body = write && o.body ? parse(o.body, await readJson(c)) : ({} as B);
    const q = o.q ? parse(o.q, c.req.query()) : ({} as Q);
    let result = await db.tenant(me.factoryId, async (tx) => {
      const x = makeCtx(tx, me, c, sub.features, { body, q, p: c.req.param() as Record<string, string> }) as Ctx<B, Q>;
      if (o.perm) { const list = [o.perm].flat(); if (!list.some((p) => x.can(p))) x.need(list[0]!); }
      return run(x);
    }, { timeout: o.timeout });
    if (result instanceof After) result = await result.run();
    if (result instanceof Response) return result;
    c.header("Cache-Control", "no-store");
    return c.json(J(result));
  });
}
/** খালি তালিকা মানে সব ফিচার খোলা */
export const hasFeature = (features: string[], f: string) => features.length === 0 || features.includes(f);

export function onError(e: unknown, c: Context): Response {
  if (e instanceof Fail) return c.json({ error: { code: e.code, message: e.bn, message_en: e.en, data: e.data } }, e.status);
  const x = e as any;
  const pgCode = x?.meta?.driverAdapterError?.cause?.originalCode ?? x?.cause?.originalCode ?? x?.code;
  const msg = String(x?.message ?? "");
  if (x?.code === "P2002" || pgCode === "23505") return onError(conflict("এটি আগেই আছে। অন্য কোড বা নাম দিন।", "This already exists. Use another code or name.", "DUPLICATE"), c);
  if (x?.code === "P2003" || pgCode === "23503") return onError(bad("যেটি বাছা হয়েছে তা আর নেই। তালিকা থেকে আবার বাছুন।", "The chosen item no longer exists. Pick it again."), c);
  if (x?.code === "P2025") return onError(notFound(), c);
  if (msg.includes("append-only") || msg.includes("is locked")) return onError(new Fail(423, "LOCKED", "এই হিসাব লক করা। সংশোধনী এন্ট্রি দিন।", "This is locked. Add a correction instead."), c);
  if (x?.code === "P2023" || x?.code === "P2007" || msg.includes("invalid input syntax for type uuid")) return onError(notFound(), c);
  report(e, routePath(c));
  return c.json({ error: { code: "SERVER", message: "সার্ভারে সমস্যা হয়েছে। একটু পর আবার চেষ্টা করুন।", message_en: "Something went wrong on the server. Try again shortly." } }, 500);
}
/** ভুলের রিপোর্ট: শুধু ধরন, কোড ও route। Prisma-র বার্তায় পাঠানো মান থাকতে পারে, তাই production-এ বার্তা লেখা হয় না। */
export function report(e: unknown, where: string) {
  const x = e as any;
  const stack = String(x?.stack ?? "").split("\n").filter((l) => l.trim().startsWith("at ")).slice(0, 6).map((l) => l.trim());
  console.error(JSON.stringify({ level: "error", where, name: x?.name, code: x?.code, stack, ...(config.prod ? {} : { message: String(x?.message).slice(-600) }) }));
  void toSentry({ level: "error", transaction: where, exception: { values: [{ type: x?.name ?? "Error", value: String(x?.code ?? ""), stacktrace: { frames: stack.map((l) => ({ function: l.replace(/^at /, "") })).reverse() } }] } });
}
/** মানুষকে জানানোর মতো ঘটনা: হিসাব না মেলা, backup না হওয়া, sync আটকে থাকা। শুধু সংখ্যা ও কারখানার id। */
export function alert(what: string, data: Record<string, number | string | boolean | null> = {}) {
  console.error(JSON.stringify({ level: "alert", what, ...data }));
  void toSentry({ level: "warning", message: { formatted: what }, extra: data });
}
/** Sentry বা একই নিয়মের যেকোনো সেবা। শ্রমিকের কোনো তথ্য, বার্তা, body বা header যায় না। */
async function toSentry(event: object) {
  const m = /^(https?):\/\/([^@:]+)(?::[^@]*)?@([^/]+)\/(\d+)$/.exec(process.env.SENTRY_DSN ?? "");
  if (!m) return;
  const id = randomUUID().replaceAll("-", ""), at = new Date().toISOString();
  const body = [{ event_id: id, sent_at: at }, { type: "event" }, { event_id: id, timestamp: at, platform: "node", server_name: "api", environment: config.prod ? process.env.APP_ENV ?? "production" : "development", ...event }].map((v) => JSON.stringify(v)).join("\n");
  await fetch(`${m[1]}://${m[3]}/api/${m[4]}/envelope/`, { method: "POST", headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": `Sentry sentry_version=7, sentry_client=karkhana/1.0, sentry_key=${m[2]}` }, body, signal: AbortSignal.timeout(8_000) }).catch(() => console.error(JSON.stringify({ level: "error", where: "sentry" })));
}
export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "তারিখ ঠিক নয়");
export const zId = z.uuid();
export const zMoney = z.number().int().min(0).max(1e13);
export const zQty = z.number().int().min(0).max(1e12);
