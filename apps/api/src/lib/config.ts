import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
const env = process.env;
const prod = env.NODE_ENV === "production";
function key(name: string): Buffer {
  const v = env[name];
  if (!v) { if (prod) throw new Error(`${name} সেট করা নেই`); return Buffer.alloc(32, name); }
  const b = Buffer.from(v, "base64");
  if (b.length !== 32) throw new Error(`${name} ৩২ বাইটের base64 হতে হবে`);
  return b;
}
const need = (name: string, dev: string) => env[name] ?? (prod ? (() => { throw new Error(`${name} সেট করা নেই`); })() : dev);
export const config = {
  prod,
  port: Number(env.PORT ?? 4000),
  appUrl: need("APP_URL", "http://localhost:4000").replace(/\/$/, ""),
  dbApp: need("DATABASE_APP_URL", "postgresql://karkhana_app:karkhana_app@localhost:5432/karkhana"),
  dbPlatform: need("DATABASE_PLATFORM_URL", "postgresql://karkhana_platform:karkhana_platform@localhost:5432/karkhana"),
  dataKey: key("DATA_KEY"), hashKey: key("HASH_KEY"),
  storageDir: resolve(env.STORAGE_DIR ?? "./storage"),
  erasedLog: resolve(env.ERASED_LOG ?? "./erased.jsonl"),
  webDir: resolve(env.WEB_DIR ?? "../web/out"),
  geckox: { url: (env.GECKOX_URL ?? "https://geckox.net").replace(/\/$/, ""), code: env.GECKOX_TOOL_CODE ?? "geckox-karkhana", secret: env.GECKOX_TOOL_SECRET ?? "" },
  appOrigins: ["https://localhost", "capacitor://localhost", ...(prod ? [] : ["http://localhost:3000"])],
  appScheme: "karkhana",
  /** Android অ্যাপ নামানোর ঠিকানা; ফাঁকা হলে কোথাও লিংক দেখায় না */
  appDownload: env.APP_DOWNLOAD_URL || null,
  /** চালু থাকলে প্রতি রাতে ডেমো কারখানা নতুন করে বসে */
  demo: env.DEMO === "1",
  chromium: env.CHROMIUM_PATH,
  bootId: randomBytes(4).toString("hex"),
};
