/** e2e-র সার্ভার: খালি database, নকল GeckoX (৪৯৯৮), API ও ওয়েব (৪১০০), অ্যাপ build (৩০০০) */
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
const root = resolve(import.meta.dirname, ".."), db = "localhost:5432/karkhana_e2e";
execFileSync("node", ["scripts/db-setup.mjs"], { cwd: root, stdio: "pipe", env: { ...process.env, TEST_DB: "1", DB_NAME: "karkhana_e2e" } });
Object.assign(process.env, { DATABASE_APP_URL: `postgresql://karkhana_app:karkhana_app@${db}`, DATABASE_PLATFORM_URL: `postgresql://karkhana_platform:karkhana_platform@${db}`, STORAGE_DIR: "/tmp/karkhana-e2e-storage", GECKOX_URL: "http://localhost:4998", GECKOX_TOOL_SECRET: "test-secret", APP_URL: "http://localhost:4100", PORT: "4100", WEB_DIR: join(root, "apps/web/out") });
const { FakeHub } = await import("../apps/api/test/fake-hub.ts"), hub = new FakeHub("test-secret", "geckox-karkhana", "http://localhost:4100");
const { db: data } = await import("../apps/api/src/lib/db.ts"), { createFactory } = await import("../apps/api/src/lib/setup.ts"), { ticket } = await import("../apps/api/src/lib/session.ts");
hub.users.set(1, { id: 1, name: "অ্যাডমিন", admin: true, access: null });
hub.start(4998);
const { FakeAi } = await import("../apps/api/test/fake-ai.ts"), ai = new FakeAi(), { savePlatformSetting } = await import("../apps/api/src/lib/platform.ts"); await ai.start(4997);
Object.assign(process.env, { AI_API_KEY: "test", AI_BASE_URL: "http://localhost:4997" });
// পাঠানো তালিকা থেকেই কোড খুঁজে উত্তর দেয়, যেমন আসলটি দেবে
ai.answer = (q) => { const text = q.messages[0].content.at(-1).text as string, code = /^(\S+): রহিমা$/m.exec(text)?.[1] ?? "", step = /^ {2}(P\d+S\d+): কাটিং$/m.exec(text)?.[1] ?? ""; const row = { product: step.split("S")[0], step, size: "", reject: "0", repair: "0" }; return { body: { unread: "", rows: [{ ...row, read: "রহিমা কাটিং ৩০", worker: code, good: "30", sure: true }, { ...row, read: "অস্পষ্ট নাম ১৫", worker: "", good: "15", sure: false }] } }; };
await import("../apps/api/src/main.ts");
const { applyAccess } = await import("../apps/api/src/lib/geckox.ts");
let next = 100;
const app = join(root, "apps/web/.next-app"), TYPE: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".webp": "image/webp" };
createServer(async (q, r) => {
  const url = new URL(q.url!, "http://x");
  if (url.pathname === "/__ai") { await savePlatformSetting("ai", { on: url.searchParams.get("on") === "1" }, "test"); r.writeHead(200); return r.end("{}"); }
  // টেস্টের জন্য নতুন মালিক: আসলটিতে GeckoX থেকে কেনার পর তৈরি হয়
  if (url.pathname === "/__owner") {
    const id = ++next, pack = url.searchParams.get("pack") ?? "both";
    hub.users.set(id, { id, name: "মালিক " + id, access: hub.access(pack, { startDaysAgo: 20 }) });
    const owner = await data.platform.ownerAccount.create({ data: { externalId: String(id), name: "মালিক " + id } });
    const f = await createFactory({ ownerExternalId: String(id), owner, name: "কারখানা " + id, kind: "sewing" });
    await applyAccess(f.id, hub.access(pack, { startDaysAgo: 20 }) as any);
    const m = await data.tenant(f.id, (tx) => tx.member.findFirstOrThrow({ where: { role: "owner" } }));
    const challenge = url.searchParams.get("challenge"), code = challenge ? await ticket("app", { factoryId: f.id, memberId: m.id, ownerId: owner.id, challenge }, 5) : null;
    r.writeHead(200, { "Content-Type": "application/json" }); return r.end(JSON.stringify({ id, factoryId: f.id, code }));
  }
  const file = extname(url.pathname) ? url.pathname : url.pathname === "/" ? "/index.html" : url.pathname.replace(/\/$/, "") + ".html";
  try { const b = await readFile(join(app, decodeURIComponent(file))); r.writeHead(200, { "Content-Type": TYPE[extname(file)] ?? "application/octet-stream" }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(3000);
