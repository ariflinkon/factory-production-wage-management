/** সার্ভার ছাড়া চলা ডেমো সাইট: apps/web-এর static পাতা + /demo-তে worker, database ও নমুনা */
import { cpSync, copyFileSync, mkdirSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const here = fileURLToPath(new URL(".", import.meta.url)), web = here + "../web", site = here + "site";
const run = (args, cwd, env = {}) => { const r = spawnSync(args[0], args.slice(1), { cwd, stdio: "inherit", env: { ...process.env, ...env } }); if (r.status) process.exit(r.status ?? 1); };
if (!process.argv.includes("--keep")) run([process.execPath, "build.mjs"], here);
run(["pnpm", "exec", "next", "build"], web, { NEXT_DIST: ".next-demo", NEXT_PUBLIC_DEMO: "1", NODE_ENV: "production" });
rmSync(site, { recursive: true, force: true }); cpSync(web + "/.next-demo", site, { recursive: true, filter: (f) => !/\/(cache|server|types|trace)/.test(f.slice(web.length)) });
for (const d of ["admin", "tv", "w", "s", "join", "welcome", "about"]) for (const f of [d, d + ".html", d + ".txt"]) rmSync(`${site}/${f}`, { recursive: true, force: true });
mkdirSync(site + "/demo", { recursive: true });
for (const f of ["worker.js", "pglite.wasm", "initdb.wasm", "pglite.data", "data.tgz", "data.json"]) copyFileSync(`${here}dist/${f}`, `${site}/demo/${f}`);
copyFileSync(web + "/node_modules/@fontsource-variable/anek-bangla/files/anek-bangla-bengali-wght-normal.woff2", site + "/demo/font.woff2");
writeFileSync(site + "/robots.txt", "User-agent: *\nDisallow: /\n");
writeFileSync(site + "/.htaccess", `Options -Indexes
DirectoryIndex index.html
DirectorySlash Off
AddType application/wasm .wasm
RewriteEngine On
RewriteCond %{HTTPS} off
RewriteCond %{HTTP:X-Forwarded-Proto} !https
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [R=301,L]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{DOCUMENT_ROOT}%{REQUEST_URI}.html -f
RewriteRule ^(.+[^/])$ $1.html [L]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{DOCUMENT_ROOT}/$1.html -f
RewriteRule ^(.+)/$ $1.html [L]
ErrorDocument 404 /404.html
AddOutputFilterByType DEFLATE text/html text/css text/javascript application/javascript application/json application/wasm application/octet-stream
<FilesMatch "\\.data$">
ForceType application/octet-stream
</FilesMatch>
<IfModule mod_headers.c>
Header set X-Robots-Tag "noindex"
Header set X-Content-Type-Options "nosniff"
Header set Referrer-Policy "strict-origin-when-cross-origin"
Header set Cache-Control "no-cache"
<FilesMatch "\\.(woff2|jpg|png|svg)$">
Header set Cache-Control "public, max-age=604800"
</FilesMatch>
</IfModule>
`);
console.log(readdirSync(site).join(" "));
