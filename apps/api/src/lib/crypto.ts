import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { config } from "./config.ts";

/** AES-256-GCM: version(1) | iv(12) | tag(16) | data */
export function sealBytes(data: Uint8Array): Buffer {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", config.dataKey, iv);
  const body = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([Buffer.of(1), iv, c.getAuthTag(), body]);
}
export function openBytes(b: Buffer): Buffer {
  if (b[0] !== 1) throw new Error("unknown cipher version");
  const d = createDecipheriv("aes-256-gcm", config.dataKey, b.subarray(1, 13));
  d.setAuthTag(b.subarray(13, 29));
  return Buffer.concat([d.update(b.subarray(29)), d.final()]);
}
export const seal = (s: string) => sealBytes(Buffer.from(s)).toString("base64");
export const open = (s: string | null | undefined) => (s ? openBytes(Buffer.from(s, "base64")).toString() : null);
export const sealed = (s: string | null | undefined) => (s ? seal(s) : null);
/** একই NID বা মোবাইল দুবার কি না দেখার জন্য; কারখানাভেদে আলাদা, তাই এক কারখানা থেকে অন্যটিতে মেলানো যায় না */
export const blind = (factoryId: string, field: string, value: string) => createHmac("sha256", config.hashKey).update(`${factoryId}|${field}|${value}`).digest("hex");
export const token = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const kdf = (pin: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scrypt(Buffer.concat([Buffer.from(pin), config.hashKey]), salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(k))));
export async function hashPin(pin: string) { const salt = randomBytes(16); return `s1$${salt.toString("base64")}$${(await kdf(pin, salt)).toString("base64")}`; }
export async function checkPin(pin: string, stored: string) {
  const [, salt, want] = stored.split("$");
  return timingSafeEqual(await kdf(pin, Buffer.from(salt!, "base64")), Buffer.from(want!, "base64"));
}
export const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
