/**
 * WhatsApp অটো, SMS ও Email-এর adapter। ডিফল্ট বন্ধ; বন্ধ থাকলে /api/me-তে চিহ্ন যায় না, API-ও 404।
 * নিজের gateway লাগবে: GeckoX-এর নম্বর বা SIM দিয়ে কাস্টমারের বার্তা যায় না।
 */
import type { PackageKind } from "@k/core";
import { mobile } from "@k/core";
import type { Tx } from "@k/db";
import { platformSetting } from "./platform.ts";
import { Fail } from "./http.ts";
export const CHANNELS = ["whatsapp", "sms", "email"] as const;
export type Channel = (typeof CHANNELS)[number];
const env = process.env;
const GATE: Record<Channel, { url?: string; key?: string }> = { whatsapp: { url: env.WHATSAPP_API_URL, key: env.WHATSAPP_API_KEY }, sms: { url: env.SMS_GATEWAY_URL, key: env.SMS_GATEWAY_KEY }, email: { url: env.SMTP_API_URL, key: env.SMTP_API_KEY } };
export const configured = (c: Channel) => !!(GATE[c].url && GATE[c].key);
export interface ChannelSetting { on: boolean; packages: PackageKind[]; quota: number }
export async function openChannels(pack: PackageKind): Promise<Channel[]> {
  const s = await platformSetting<Record<Channel, ChannelSetting>>("channels");
  return CHANNELS.filter((c) => s[c]?.on && configured(c) && s[c].packages.includes(pack));
}
export async function sendMessage(tx: Tx, pack: PackageKind, channel: Channel, to: string, body: string) {
  if (!(await openChannels(pack)).includes(channel)) throw new Fail(404, "NOT_FOUND", "এটি পাওয়া যায়নি।", "Not found.");
  const s = (await platformSetting<Record<Channel, ChannelSetting>>("channels"))[channel], from = new Date(new Date().toISOString().slice(0, 7) + "-01");
  if ((await tx.messageLog.count({ where: { channel, status: "sent", createdAt: { gte: from } } })) >= s.quota) throw new Fail(429, "QUOTA", "এ মাসের বার্তার সীমা শেষ।", "This month's message limit is used up.");
  const dest = channel === "email" ? to : mobile(to);
  if (!dest) throw new Fail(422, "INVALID", "মোবাইল নম্বর ঠিক নয়।", "The mobile number is not valid.");
  let status = "sent", error: string | null = null, cost = 0;
  try {
    const r = await fetch(GATE[channel].url!, { method: "POST", signal: AbortSignal.timeout(10_000), headers: { "Content-Type": "application/json", Authorization: `Bearer ${GATE[channel].key}` }, body: JSON.stringify({ to: dest, message: body }) });
    if (!r.ok) { status = "failed"; error = "HTTP " + r.status; } else cost = Math.round(Number(((await r.json().catch(() => ({}))) as any).cost_paisa ?? 0)) || 0;
  } catch { status = "failed"; error = "NETWORK"; }
  await tx.messageLog.create({ data: { channel, to: "•••" + dest.slice(-3), body: body.slice(0, 60), status, error, cost } as any });
  return { status };
}
