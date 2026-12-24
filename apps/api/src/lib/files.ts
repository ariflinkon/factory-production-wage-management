import { appendFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import type { Tx } from "@k/db";
import { config } from "./config.ts";
import { openBytes, sealBytes } from "./crypto.ts";
import { Fail } from "./http.ts";

const SIG: [string, (b: Buffer) => boolean][] = [
  ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/png", (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ["image/webp", (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP"],
  ["application/pdf", (b) => b.subarray(0, 5).toString() === "%PDF-"],
];
/** ধরন ফাইলের প্রথম বাইট থেকে, নাম বা header থেকে নয়। SVG নেওয়া হয় না (script থাকতে পারে)। */
export function decodeUpload(dataUrl: string, opt: { max?: number; pdf?: boolean } = {}): { bytes: Buffer; mime: string } {
  const bytes = Buffer.from(dataUrl.replace(/^data:[^,]*,/, ""), "base64");
  if (bytes.length > (opt.max ?? 3_000_000)) throw new Fail(413, "FILE_BIG", "ফাইলটি বড়। ৩ MB-এর কম ফাইল দিন।", "The file is too large. Use one under 3 MB.");
  const mime = SIG.find(([, f]) => f(bytes))?.[0];
  if (!mime || (mime === "application/pdf" && !opt.pdf)) throw new Fail(422, "FILE_TYPE", opt.pdf ? "JPG, PNG বা PDF ফাইল দিন।" : "JPG বা PNG ছবি দিন।", "Use a JPG or PNG image.");
  return { bytes, mime };
}
const at = (path: string) => join(config.storageDir, path);
export async function putRaw(path: string, bytes: Uint8Array) { await mkdir(dirname(at(path)), { recursive: true }); await writeFile(at(path), sealBytes(bytes)); }
export const getRaw = async (path: string) => openBytes(await readFile(at(path)));
export const removeRaw = (path: string) => rm(at(path), { force: true });
export async function saveFile(tx: Tx, factoryId: string, up: { bytes: Buffer; mime: string }, purpose: string, subjectId: string | null, by: string) {
  const path = `${factoryId}/${randomUUID()}`;
  await putRaw(path, up.bytes);
  return tx.storedFile.create({ data: { path, mime: up.mime, size: up.bytes.length, purpose, subjectId, by } as any });
}
/** মোছা মানুষের id database-এর বাইরে, তাই পুরোনো backup ফেরালেও "erase-again" আবার মুছতে পারে। শুধু id, নাম নয়; workerId null মানে পুরো কারখানা মোছা হয়েছে। */
export async function logErased(factoryId: string, workerId: string | null) { await mkdir(dirname(config.erasedLog), { recursive: true }); await appendFile(config.erasedLog, JSON.stringify({ factoryId, workerId }) + "\n"); }
export async function erasedAll(): Promise<{ factoryId: string; workerId: string | null }[]> { try { return (await readFile(config.erasedLog, "utf8")).split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } }
