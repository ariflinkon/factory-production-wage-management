/** node:crypto-র যতটুকু API ব্যবহার করে, browser-এ চলার মতো করে */
import { gcm } from "@noble/ciphers/aes.js";
import { hmac } from "@noble/hashes/hmac.js";
import { scrypt as derive } from "@noble/hashes/scrypt.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { Buffer } from "buffer";
const bytes = (v: string | Uint8Array, enc?: any) => (typeof v === "string" ? Buffer.from(v, enc ?? "utf8") : v), join = (l: Uint8Array[]) => Buffer.concat(l as any), out = (b: Uint8Array, enc?: string): any => (enc ? Buffer.from(b).toString(enc) : Buffer.from(b));
class Sum { private l: Uint8Array[] = []; constructor(private f: (b: Uint8Array) => Uint8Array) {} update(v: string | Uint8Array, enc?: string) { this.l.push(bytes(v, enc)); return this; } digest(enc?: string) { return out(this.f(join(this.l)), enc); } }
const only = (a: string) => { if (a !== "sha256") throw new Error(a); };
export const createHash = (a: string) => (only(a), new Sum((b) => sha256(new Uint8Array(b))));
export const createHmac = (a: string, key: string | Uint8Array) => (only(a), new Sum((b) => hmac(sha256, new Uint8Array(bytes(key)), new Uint8Array(b))));
export const randomBytes = (n: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(n)));
export const randomUUID = () => crypto.randomUUID();
export const randomInt = (a: number, b?: number) => { const lo = b === undefined ? 0 : a, hi = b ?? a; return lo + Math.floor((crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32) * (hi - lo)); };
export const timingSafeEqual = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
export const scrypt = (p: Uint8Array, salt: Uint8Array, len: number, o: { N: number; r: number; p: number }, cb: (e: Error | null, k: Uint8Array) => void) => cb(null, Buffer.from(derive(new Uint8Array(p), new Uint8Array(salt), { ...o, dkLen: len })));
export function createCipheriv(_: string, key: Uint8Array, iv: Uint8Array) { let all: Uint8Array = new Uint8Array(); return { update: (d: Uint8Array) => { all = gcm(new Uint8Array(key), new Uint8Array(iv)).encrypt(new Uint8Array(d)); return Buffer.from(all.subarray(0, all.length - 16)); }, final: () => Buffer.alloc(0), getAuthTag: () => Buffer.from(all.subarray(all.length - 16)) }; }
export function createDecipheriv(_: string, key: Uint8Array, iv: Uint8Array) { let tag: Uint8Array; return { setAuthTag: (t: Uint8Array) => { tag = t; }, update: (d: Uint8Array) => Buffer.from(gcm(new Uint8Array(key), new Uint8Array(iv)).decrypt(new Uint8Array(join([d, tag])))), final: () => Buffer.alloc(0) }; }
export const createSign = (): never => { throw new Error("no signing in the demo"); };
export const webcrypto = globalThis.crypto;
export default { createHash, createHmac, randomBytes, randomUUID, randomInt, webcrypto };
