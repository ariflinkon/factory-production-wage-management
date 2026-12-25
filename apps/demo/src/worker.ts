import "./shim/globals.ts";
/** পুরো API ও database এই worker-এর ভেতরে, দর্শকের নিজের ব্রাউজারে। কোনো তথ্য বাইরে যায় না; পাতা নতুন করে খুললে আবার শুরুর অবস্থা। */
import { PGlite } from "@electric-sql/pglite";
import { plain, use } from "./shim/pg.ts";
import { forward } from "./dates.ts";
const at = (f: string) => new URL(f + self.location.search, self.location.href), need = async (f: string) => { const r = await fetch(at(f)); if (!r.ok) throw new Error(f + " " + r.status); return r; };
let total = 0, got = 0;
async function take(f: string, size: number): Promise<Blob> {
  total += size; const r = await need(f), read = r.body!.getReader(), parts: Uint8Array[] = [];
  for (;;) { const { done, value } = await read.read(); if (done) break; parts.push(value); got += value.length; postMessage({ part: Math.min(0.97, got / total) }); }
  return new Blob(parts as BlobPart[]);
}
/** আগেই ছোট করা, তাই সার্ভারের সেটিংসের ওপর ভরসা নেই */
const wide = (b: Blob) => new Response(b.stream().pipeThrough(new DecompressionStream("gzip"))).blob();
const start = (async () => {
  const info = await (await need("data.json")).json(), sizes = info.sizes;
  const [wasm, init, fs, data] = await Promise.all([take("pglite.wasm.gz", sizes.wasm).then(wide), take("initdb.wasm", sizes.init), take("pglite.data.gz", sizes.fs).then(wide), take("data.tgz", sizes.data)]);
  const lite = await PGlite.create({ pgliteWasmModule: await WebAssembly.compile(await wasm.arrayBuffer()), initdbWasmModule: await WebAssembly.compile(await init.arrayBuffer()), fsBundle: fs, loadDataDir: new File([data], "data.tgz", { type: "application/x-gzip" }), serializers: plain }); use(lite);
  await forward(lite, info.made);
  const { api } = await import("../../api/src/app.ts"), kinds = await (await api.request("/api/demo")).json();
  postMessage({ ready: kinds.kinds });
  return api;
})();
start.catch((e) => { console.error(e); postMessage({ broken: true }); });
/** একটিই database connection, তাই এক সময়ে একটি অনুরোধ */
let last: Promise<unknown> = Promise.resolve();
self.onmessage = ({ data: q }: MessageEvent<{ id: number; method: string; path: string; headers: Record<string, string>; body?: string }>) => {
  last = last.then(async () => {
    const api = await start, r = await api.request(q.path, { method: q.method, headers: q.headers, body: q.body });
    const b = await r.arrayBuffer(); postMessage({ id: q.id, status: r.status, type: r.headers.get("content-type"), body: b }, { transfer: [b] });
  }).catch(() => postMessage({ id: q.id, status: 500, type: "application/json", body: new TextEncoder().encode("null").buffer }));
};
