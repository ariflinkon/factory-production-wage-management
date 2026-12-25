/** সার্ভার ছাড়া চলা ডেমো সাইট: apps/web-এর static পাতা + /demo-তে worker, database ও নমুনা */
import { cpSync, copyFileSync, mkdirSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const here = fileURLToPath(new URL(".", import.meta.url)), web = here + "../web", site = here + "site";
/** geckox.net-এর যে ফোল্ডারে বসে */
const ROOT = process.env.DEMO_ROOT ?? "/factory-demo";
const run = (args, cwd, env = {}) => { const r = spawnSync(args[0], args.slice(1), { cwd, stdio: "inherit", env: { ...process.env, ...env } }); if (r.status) process.exit(r.status ?? 1); };
if (!process.argv.includes("--keep")) run([process.execPath, "build.mjs"], here);
run(["pnpm", "exec", "next", "build"], web, { NEXT_DIST: ".next-demo", NEXT_PUBLIC_DEMO: "1", NEXT_PUBLIC_ROOT: ROOT, NEXT_PUBLIC_DEMO_V: Date.now().toString(36), NODE_ENV: "production" });
rmSync(site, { recursive: true, force: true }); cpSync(web + "/.next-demo", site, { recursive: true, filter: (f) => !/\/(cache|server|types|trace)/.test(f.slice(web.length)) });
for (const d of ["admin", "tv", "w", "s", "join", "welcome", "about"]) for (const f of [d, d + ".html", d + ".txt"]) rmSync(`${site}/${f}`, { recursive: true, force: true });
mkdirSync(site + "/demo", { recursive: true });
for (const f of ["worker.js", "pglite.wasm.gz", "initdb.wasm", "pglite.data.gz", "data.tgz", "data.json"]) copyFileSync(`${here}dist/${f}`, `${site}/demo/${f}`);
copyFileSync(web + "/node_modules/@fontsource-variable/anek-bangla/files/anek-bangla-bengali-wght-normal.woff2", site + "/demo/font.woff2");
writeFileSync(site + "/.htaccess", `Options -Indexes
DirectoryIndex index.html
RewriteEngine On
RewriteBase ${ROOT}/
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^ - [R=404,L]
ErrorDocument 404 ${ROOT}/404.html
<IfModule mod_deflate.c>
AddOutputFilterByType DEFLATE text/javascript application/wasm
</IfModule>
<IfModule mod_expires.c>
ExpiresActive Off
</IfModule>
<IfModule mod_headers.c>
Header set X-Robots-Tag "noindex"
Header set Cache-Control "no-cache"
<FilesMatch "\\.(woff2|gz|tgz)$">
Header set Cache-Control "public, max-age=604800"
</FilesMatch>
</IfModule>
`);
console.log(readdirSync(site).join(" "));
