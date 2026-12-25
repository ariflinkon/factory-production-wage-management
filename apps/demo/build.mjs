import { build } from "esbuild";
import { copyFileSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const here = fileURLToPath(new URL(".", import.meta.url)), root = here + "../..", out = here + "dist";
mkdirSync(out, { recursive: true });
const alias = { "@k/core": root + "/packages/core/src/index.ts", "@k/db": root + "/packages/db/src/index.ts", pg: here + "src/shim/pg.ts" };
const builtins = { name: "builtins", setup(b) { b.onResolve({ filter: /^(node:)?(crypto|fs|fs\/promises|path|module|url|os|process|events|async_hooks)$/ }, (a) => ({ path: here + `src/shim/${a.path.endsWith("crypto") ? "crypto" : "node"}.ts` })); b.onResolve({ filter: /^(node:)?buffer$/ }, () => ({ path: here + "src/shim/buffer.ts" })); b.onResolve({ filter: /^real-buffer$/ }, () => ({ path: realpathSync(here + "node_modules/buffer/index.js") })); } };
const none = here + "src/shim/none.ts", swap = { name: "swap", setup(b) { b.onResolve({ filter: /print\/render\.ts$|^\.\/render\.ts$/ }, () => ({ path: here + "src/shim/render.ts" })); b.onResolve({ filter: /^@anthropic-ai\/sdk/ }, () => ({ path: none })); } };
if (process.argv.includes("seed") || !process.argv[2]) {
  await build({ entryPoints: [here + "src/seed.ts"], outfile: out + "/seed.mjs", bundle: true, platform: "node", format: "esm", target: "node22", alias, plugins: [swap], external: ["@electric-sql/pglite"], banner: { js: 'import{createRequire as __r}from"node:module";const require=__r(import.meta.url);' } });
  const r = spawnSync(process.execPath, [out + "/seed.mjs", root, out], { stdio: "inherit" }); if (r.status) process.exit(r.status ?? 1);
}

if (process.argv.includes("app") || !process.argv[2]) {
  const shim = (f) => here + `src/shim/${f}.ts`, pg = here + "node_modules/@electric-sql/pglite/dist/";
  await build({
    entryPoints: [here + "src/worker.ts"], outfile: out + "/worker.js", bundle: true, platform: "browser", format: "esm", target: "es2022", minify: true, legalComments: "none", logOverride: { "import-is-undefined": "error" }, plugins: [swap, builtins],
    alias: { ...alias, "hono/cookie": shim("cookie"), },
    define: { "process.env.NODE_ENV": '"production"' }, loader: { ".node": "empty" },
  });
  copyFileSync(pg + "initdb.wasm", out + "/initdb.wasm");
  for (const f of ["pglite.wasm", "pglite.data"]) writeFileSync(`${out}/${f}.gz`, gzipSync(readFileSync(pg + f), { level: 9 }));
  const size = (f) => statSync(out + "/" + f).size, info = JSON.parse(readFileSync(out + "/data.json", "utf8"));
  writeFileSync(out + "/data.json", JSON.stringify({ ...info, sizes: { wasm: size("pglite.wasm.gz"), init: size("initdb.wasm"), fs: size("pglite.data.gz"), data: size("data.tgz") } }));
}
