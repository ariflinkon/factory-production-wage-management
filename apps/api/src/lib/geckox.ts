/**
 * GeckoX login ও subscription-এর adapter। চুক্তি: GeckoX-Business-Hub/docs/online-tools.md।
 * অন্য কোনো login বা billing এলে শুধু এই ফাইল বদলাবে।
 */
import { createHash, createHmac } from "node:crypto";
import type { Context } from "hono";
import { packageAllows, type PackageKind } from "@k/core";
import { config } from "./config.ts";
import { db } from "./db.ts";
import { same } from "./crypto.ts";
import { Fail } from "./http.ts";

export interface HubUser { id: number; name: string; email: string | null; phone: string | null; company: string | null; locale: string; admin: boolean }
export interface HubAccess { license: string; plan: string | null; trial: boolean; starts_at: number | null; ends_at: number | null; active: boolean; plan_name: string | null; status: string; grace_until: number | null; entitlements: Record<string, unknown> | null }

export const sign = (direction: "tool-to-site" | "site-to-tool", path: string, ts: string, body: string, secret = config.geckox.secret) =>
  createHmac("sha256", secret).update([direction, path, ts, createHash("sha256").update(body).digest("hex")].join("\n")).digest("hex");

const silent = () => new Fail(503, "GECKOX_SILENT", "GeckoX-এর সঙ্গে যোগাযোগ হচ্ছে না। একটু পর আবার চেষ্টা করুন।", "GeckoX does not answer. Try again shortly.");
async function hub<T>(path: string, data: object, seconds = 10): Promise<T> {
  if (!config.geckox.secret) throw new Fail(503, "GECKOX_OFF", "GeckoX login এখনো সেট করা হয়নি।", "GeckoX sign-in is not set up yet.");
  const body = JSON.stringify(data), ts = String(Math.floor(Date.now() / 1000)), full = `/api/tools/${config.geckox.code}/${path}`;
  let r: Response;
  try {
    r = await fetch(config.geckox.url + full, { method: "POST", body, signal: AbortSignal.timeout(seconds * 1000), headers: { "Content-Type": "application/json", Accept: "application/json", "X-GX-Timestamp": ts, "X-GX-Signature": sign("tool-to-site", full, ts, body) } });
  } catch { throw silent(); }
  if (r.status >= 500) throw silent();
  if (!r.ok) throw new Fail(401, "GECKOX_REFUSED", "ঢোকার লিংকের সময় শেষ। আবার চেষ্টা করুন।", "The sign-in link has expired. Try again.");
  return (await r.json()) as T;
}
export const redeem = (code: string) => hub<{ area: "app" | "admin"; user: HubUser; access: HubAccess | null }>("session", { code });
export const askAccess = (user: string) => hub<{ access: HubAccess | null; admin: boolean }>("access", { user: Number(user) });
export const openUrl = (state: string, area: "app" | "admin") => `${config.geckox.url}/tools/${config.geckox.code}/open?state=${state}${area === "admin" ? "&area=admin" : ""}`;
export const startUrl = () => `${config.geckox.url}/tools/${config.geckox.code}/start`;
export const plansUrl = () => `${config.geckox.url}/tools/${config.geckox.code}/plans`;

/** GeckoX থেকে আসা signed call; body একবারই পড়া হয় */
export async function fromHub(c: Context): Promise<any> {
  const body = await c.req.text(), ts = c.req.header("x-gx-timestamp") ?? "", sig = (c.req.header("x-gx-signature") ?? "").toLowerCase();
  if (!config.geckox.secret || !/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 60 || !same(sig, sign("site-to-tool", c.req.path, ts, body))) throw new Fail(401, "BAD_SIGNATURE", "সই মেলেনি।", "Bad signature.");
  return JSON.parse(body || "{}");
}

/** plan code: mobile-25 / cloud-50 / both-150, অথবা entitlements.package ও max_workers */
export function readAccess(a: HubAccess) {
  const e = a.entitlements ?? {};
  const m = /^(mobile|cloud|both)(?:-(\d+))?/.exec(a.plan ?? "");
  const pack = a.trial ? "both" : ((["mobile", "cloud", "both"].includes(e.package as string) ? e.package : m?.[1]) as PackageKind | undefined);
  if (!pack) throw new Fail(503, "PLAN_UNKNOWN", "প্যাকেজের ধরন বোঝা যায়নি। সাপোর্টে জানান।", "The package type is unknown. Contact support.");
  return { pack, workers: typeof e.max_workers === "number" ? e.max_workers : m?.[2] ? Number(m[2]) : null, features: Array.isArray(e.features) ? (e.features as string[]) : [] };
}

export async function applyAccess(factoryId: string, a: HubAccess | null): Promise<void> {
  const old = await db.platform.subscription.findUnique({ where: { factoryId } });
  if (old?.source === "manual" && old.endsAt > new Date()) return;
  if (!a) return;
  const r = readAccess(a);
  const startsAt = new Date((a.starts_at ?? Math.floor(Date.now() / 1000)) * 1000), endsAt = new Date((a.ends_at ?? 0) * 1000);
  const termMonths = Math.max(1, Math.round((endsAt.getTime() - startsAt.getTime()) / (30.4 * 86_400_000)));
  const data = { source: "geckox", licenseId: a.license, package: r.pack, trial: a.trial, workerLimit: r.workers, features: r.features, startsAt, endsAt, termMonths, status: ["suspended", "revoked"].includes(a.status) ? "suspended" : "active" };
  const changed = !old || old.package !== r.pack || old.trial !== a.trial || old.workerLimit !== r.workers || old.endsAt.getTime() !== endsAt.getTime();
  // কেনার মুহূর্তের দাম ধরে রাখা হয়; পরে ছক বদলালেও এই মেয়াদের বাড়ানোর হিসাব বদলায় না
  const cell = changed && !a.trial ? await db.platform.priceRow.findFirst({ where: { active: true, package: r.pack, workersUpTo: r.workers ?? -1, termMonths } }) : null;
  const paid = changed ? { price: cell?.price ?? 0n, priceId: cell?.id ?? null } : {};
  await db.platform.subscription.upsert({ where: { factoryId }, create: { factoryId, ...data, ...paid }, update: { ...data, ...paid } });
  if (changed) {
    const kind = !old ? "start" : old.trial && !a.trial ? "bought" : old.package !== r.pack ? "package" : "renewed";
    await db.platform.subscriptionEvent.create({ data: { factoryId, kind, fromPackage: old?.package, toPackage: r.pack, by: "geckox", detail: { license: a.license, trial: a.trial, endsAt } } });
  }
  await devicesAfter(factoryId, r.pack);
}
/** ফোন কখনো মোছা হয় না। অপাঠানো এন্ট্রি থাকলে আগে সেগুলো নেওয়া হয়, তারপর স্থগিত। */
export async function devicesAfter(factoryId: string, pack: PackageKind) {
  for (const client of ["app", "web"] as const) {
    if (packageAllows(pack, client)) await db.platform.device.updateMany({ where: { factoryId, client, status: { in: ["suspended", "draining"] } }, data: { status: "active" } });
    else await db.platform.device.updateMany({ where: { factoryId, client, status: "active" }, data: { status: "draining" } });
  }
}
const asked = new Map<string, number>();
/** প্রতি ১৫ মিনিটে একবার; GeckoX সাড়া না দিলে শেষ জানা অবস্থাই চলে */
export async function refreshAccess(factoryId: string, force = false) {
  if (!config.geckox.secret || (!force && Date.now() - (asked.get(factoryId) ?? 0) < 900_000)) return;
  asked.set(factoryId, Date.now());
  const f = await db.platform.factory.findUnique({ where: { id: factoryId } });
  if (!f || f.isDemo) return;
  try { await applyAccess(factoryId, (await askAccess(f.ownerExternalId.split("#")[0]!)).access); } catch (e) { if (force) throw e; }
}
