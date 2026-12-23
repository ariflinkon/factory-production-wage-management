/** FCM push। key না থাকলে কিছু পাঠানো হয় না, notification অ্যাপের ভেতরে থাকে। */
import { createSign } from "node:crypto";
import { dhaka } from "@k/core";
import { db } from "./db.ts";
import { settingsOf } from "./setup.ts";
import { publicBrand } from "./platform.ts";
interface Key { project_id: string; client_email: string; private_key: string }
const key = (): Key | null => { try { return process.env.FCM_SERVICE_ACCOUNT ? JSON.parse(process.env.FCM_SERVICE_ACCOUNT) : null; } catch { return null; } };
let auth: { token: string; until: number } | null = null;
async function access(k: Key) {
  if (auth && auth.until > Date.now()) return auth.token;
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url"), now = Math.floor(Date.now() / 1000), head = `${b({ alg: "RS256", typ: "JWT" })}.${b({ iss: k.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(10_000), body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${createSign("RSA-SHA256").update(head).sign(k.private_key, "base64url")}` }) });
  if (!r.ok) throw new Error("FCM token HTTP " + r.status);
  auth = { token: ((await r.json()) as any).access_token, until: Date.now() + 3_000_000 };
  return auth.token;
}
/** টাকার অঙ্ক লুকানো: ৳ বা অঙ্ক থাকলে push-এ শুধু শিরোনাম */
export const pushText = (body: string, hide: boolean) => (hide && /৳/.test(body) ? "বিস্তারিত অ্যাপে দেখুন" : body);
export const quiet = (time: string, from: string, to: string) => (from === to ? false : from < to ? time >= from && time < to : time >= from || time < to);
export async function pushTick() {
  const k = key();
  if (!k) return;
  const since = new Date(Date.now() - 12 * 3_600_000), devices = (await db.platform.device.findMany({ where: { pushToken: { not: null }, status: "active", client: "app" } }));
  for (const [factoryId, ds] of Map.groupBy(devices, (d) => d.factoryId)) {
    await db.tenant(factoryId, async (tx) => {
      const { wage } = await settingsOf(tx, factoryId);
      if (quiet(dhaka(Date.now()).time, wage.quietFrom, wage.quietTo)) return;
      const list = await tx.notification.findMany({ where: { pushedAt: null, at: { gte: since }, memberId: { in: ds.flatMap((d) => d.memberIds as string[]) } }, take: 50 });
      for (const n of list) {
        for (const d of ds.filter((v) => (v.memberIds as string[]).includes(n.memberId!))) {
          const r = await fetch(`https://fcm.googleapis.com/v1/projects/${k.project_id}/messages:send`, { method: "POST", signal: AbortSignal.timeout(10_000), headers: { Authorization: `Bearer ${await access(k)}`, "Content-Type": "application/json" }, body: JSON.stringify({ message: { token: d.pushToken, notification: { title: n.title, body: pushText(n.body, wage.hidePushAmount) }, data: { link: n.link ?? "/" }, android: { notification: { channel_id: "default" } } } }) });
          if (r.status === 404 || r.status === 400) await db.platform.device.update({ where: { id: d.id }, data: { pushToken: null } });
        }
        await tx.notification.update({ where: { id: n.id }, data: { pushedAt: new Date() } });
      }
    }, { timeout: 60_000 });
  }
}
export { publicBrand };
