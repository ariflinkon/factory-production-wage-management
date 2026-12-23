/** বাংলা যুক্তাক্ষর ঠিক রাখতে সব PDF ও ছবি Chromium দিয়ে। Thermal-এ যায় ছবি, লেখা নয়। */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium, type Browser } from "playwright-core";
import { escposRaster } from "@k/core";
import { config } from "../lib/config.ts";
const req = createRequire(import.meta.url);
const font = (sub: string) => readFileSync(req.resolve(`@fontsource-variable/anek-bangla/files/anek-bangla-${sub}-wght-normal.woff2`)).toString("base64");
let css = "";
const fontCss = () => (css ||= [["bengali", "U+0951-0952,U+0964-0965,U+0980-09FE,U+1CD0,U+1CD2,U+1CD5-1CD6,U+1CD8,U+1CE1,U+1CEA,U+1CED,U+1CF2,U+1CF5-1CF7,U+200C-200D,U+20B9,U+25CC,U+A8F1"], ["latin", "U+0000-00FF,U+2013-2014,U+2018-201D,U+2022,U+2212,U+00D7"]].map(([s, r]) => `@font-face{font-family:"Anek Bangla";font-weight:100 800;src:url(data:font/woff2;base64,${font(s!)}) format("woff2");unicode-range:${r}}`).join(""));
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const digits = (s: string) => esc(s).replace(/[০-৯]/g, (d) => `<i>${d}</i>`);
export const page = (body: string, style = "") => `<!doctype html><html lang="bn"><meta charset="utf-8"><style>${fontCss()}
*{box-sizing:border-box;margin:0}body{font:13px/1.45 "Anek Bangla",sans-serif;color:#1A2027;-webkit-print-color-adjust:exact}i{font-style:normal;display:inline-block;width:.77em;text-align:center}
table{border-collapse:collapse;width:100%}th,td{padding:3px 6px;text-align:left;vertical-align:top}th{font-weight:600}.n{text-align:right;white-space:nowrap}h1{font-size:19px;font-weight:700}h2{font-size:15px;font-weight:600}.m{color:#5B6670}
.grid td,.grid th{border:1px solid #9AA5AE}.grid thead th{background:#EDEFF1}.grid thead{display:table-header-group}tr{break-inside:avoid}.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #263340;padding-bottom:6px;margin-bottom:8px}.head img{max-height:44px;max-width:150px}
.total td{border-top:2px solid #263340;font-weight:700;font-size:15px}${style}</style><body>${body}`;

let browser: Promise<Browser> | null = null, busy = 0;
const wait: (() => void)[] = [];
async function withPage<T>(html: string, width: number, fn: (p: import("playwright-core").Page) => Promise<T>, scale = 1): Promise<T> {
  if (busy >= 2) await new Promise<void>((r) => wait.push(r));
  busy++;
  try {
    browser ??= chromium.launch({ executablePath: config.chromium, args: ["--disable-dev-shm-usage"] });
    const b = await browser.catch((e) => { browser = null; throw e; });
    if (!b.isConnected()) { browser = null; return await withPage(html, width, fn, scale); }
    const ctx = await b.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: scale, javaScriptEnabled: false, offline: true });
    try { const p = await ctx.newPage(); await p.setContent(html, { waitUntil: "load" }); return await fn(p); } finally { await ctx.close(); }
  } finally { busy--; wait.shift()?.(); }
}
export const closeBrowser = async () => { await (await browser)?.close(); browser = null; };
export const pdf = (html: string, o: { format?: "A4" | "A5"; landscape?: boolean; numbers?: boolean } = {}) => withPage(html, 800, async (p) => new Uint8Array(await p.pdf({ format: o.format ?? "A4", landscape: o.landscape, printBackground: true, margin: { top: "10mm", bottom: o.numbers === false ? "8mm" : "12mm", left: "10mm", right: "10mm" }, displayHeaderFooter: o.numbers !== false, headerTemplate: "<span></span>", footerTemplate: `<div style="font-size:8px;width:100%;text-align:center"><span class="pageNumber"></span> / <span class="totalPages"></span></div>` })));
/** রোল কাগজে একটানা PDF: কম্পিউটারে লাগানো thermal প্রিন্টারের জন্য */
export const roll = (html: string, mm: 58 | 80) => withPage(html, DOTS[mm] / 2, async (p) => { const h = Math.ceil((await p.locator("body").boundingBox())!.height); return new Uint8Array(await p.pdf({ width: `${DOTS[mm] / 2}px`, height: `${h + 12}px`, printBackground: true })); });
const DOTS = { 58: 384, 80: 576 } as const;
export const png = (html: string, mm: 58 | 80) => withPage(html, DOTS[mm] / 2, async (p) => new Uint8Array(await p.locator("body").screenshot({ type: "png" })), 2);
/** ছবি খুলে pixel পড়তেও Chromium; আলাদা image library লাগে না */
export async function escpos(html: string, mm: 58 | 80): Promise<Uint8Array> {
  const shot = Buffer.from(await png(html, mm)).toString("base64");
  const b = await (browser ??= chromium.launch({ executablePath: config.chromium }));
  const ctx = await b.newContext(); const p = await ctx.newPage();
  try {
    const r = await p.evaluate(`(async()=>{const i=new Image();i.src="data:image/png;base64,${shot}";await i.decode();const c=document.createElement("canvas");c.width=i.width;c.height=i.height;const g=c.getContext("2d");g.drawImage(i,0,0);const d=g.getImageData(0,0,i.width,i.height).data;let s="";for(let k=0;k<d.length;k+=32768)s+=String.fromCharCode(...d.subarray(k,k+32768));return{w:i.width,h:i.height,d:btoa(s)}})()`) as { w: number; h: number; d: string };
    return escposRaster(new Uint8Array(Buffer.from(r.d, "base64")), r.w, r.h);
  } finally { await ctx.close(); }
}
export const pdfResponse = (b: Uint8Array, name: string) => new Response(b as any, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}.pdf"`, "Cache-Control": "private, no-store" } });
