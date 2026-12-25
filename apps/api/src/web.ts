import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import type { Context } from "hono";
import { config } from "./lib/config.ts";
import { platformSetting } from "./lib/platform.ts";
import { api } from "./app.ts";
const TYPE: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".ico": "image/x-icon", ".webp": "image/webp" };
const scripts = new Map<string, string>();
/** Next-এর static পেজে inline script থাকে; 'unsafe-inline' না দিয়ে প্রতিটির hash দেওয়া হয় */
async function csp(file: string, html: string, pub: boolean) {
  let h = scripts.get(file);
  if (!h) { h = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash("sha256").update(m[1]!).digest("base64")}'`).join(" "); if (config.prod) scripts.set(file, h); }
  const pixel = pub && (await platformSetting("pixel")).metaId;
  return `default-src 'self'; script-src 'self' ${h}${pixel ? " https://connect.facebook.net" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:${pixel ? " https://www.facebook.com" : ""}; connect-src 'self'${pixel ? " https://www.facebook.com" : ""}; font-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'`;
}
export async function serveWeb(c: Context): Promise<Response> {
  const path = normalize(decodeURIComponent(c.req.path)).replace(/^(\.\.[/\\])+/, "");
  const tries = extname(path) ? [path] : [path.replace(/\/$/, "") + ".html", join(path, "index.html")];
  for (const t of [...tries, "404.html"]) {
    const file = join(config.webDir, t);
    if (!file.startsWith(config.webDir) || !(await stat(file).catch(() => null))?.isFile()) continue;
    const ext = extname(file), body = await readFile(file), h: Record<string, string> = { "Content-Type": TYPE[ext] ?? "application/octet-stream", "Cache-Control": t.includes("_next/static") || ext === ".woff2" ? "public, max-age=31536000, immutable" : "no-cache" };
    if (t.includes("brand-fonts")) h["Access-Control-Allow-Origin"] = "*"; // GeckoX-এর Branding পাতার প্রিভিউ
    if (ext === ".html") { h["Content-Security-Policy"] = await csp(file, body.toString(), t === "about.html"); h["X-Frame-Options"] = "DENY"; h["Permissions-Policy"] = "camera=(self), microphone=(self), geolocation=()"; if (/^\/?(w|s|tv|join)\.html/.test(t)) h["X-Robots-Tag"] = "noindex, nofollow"; }
    return new Response(new Uint8Array(body), { status: t === "404.html" ? 404 : 200, headers: h });
  }
  return c.text("Not found", 404);
}
api.get("/healthz", async (c) => { const { db } = await import("./lib/db.ts"); try { await db.platform.$queryRaw`SELECT 1`; return c.json({ ok: true }); } catch { return c.json({ ok: false }, 503); } });
api.get("*", (c) => (c.req.path.startsWith("/api/") ? c.json({ error: { code: "NOT_FOUND", message: "এটি পাওয়া যায়নি।", message_en: "Not found." } }, 404) : serveWeb(c)));
