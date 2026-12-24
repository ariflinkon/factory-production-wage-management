import { bn } from "@k/core";
import { digits, esc, page } from "./render.ts";
import { d } from "./slip.ts";
const narrowOf = (size: string) => size === "58" || size === "80";
export interface Label { code: string; product: string; size: string | null; color: string | null; qty: string; unit: string; qr: string }
/** QR নষ্ট হলে বড় অক্ষরের ছোট কোডটি হাতে লেখা যায় */
export const bundleLabels = (list: Label[], size: string) => page(`<div class="labels">${list.map((l) => `<div class="label"><img src="${l.qr}"><div><b class="code">${esc(l.code)}</b><div>${esc(l.product)}</div><div>${digits([l.size && "সাইজ " + bn(l.size), l.color].filter(Boolean).join(", "))}</div><div class="q">${digits(l.qty)} ${esc(l.unit)}</div></div></div>`).join("")}</div>`,
  narrowOf(size) ? "body{padding:0 4px}.label{display:flex;gap:8px;align-items:center;padding:8px 4px;border-bottom:1px dashed #000}.label img{width:38%}.code{font-size:19px}.q{font-weight:700}" : ".labels{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3mm;padding-right:1px}.label{border:1px dashed #9AA5AE;padding:3mm;display:flex;gap:3mm;align-items:center;break-inside:avoid;min-height:32mm}.label img{width:24mm}.label div{font-size:12px}.code{font-size:16px}.label .q{font-weight:700;font-size:14px}");
export interface Card { code: string; product: string; unit: string; size: string | null; color: string | null; qty: string; order: string | null; dueDate: string | null; steps: string[]; materials: { name: string; unit: string; qty: string }[]; qr: string }
export const jobCards = (f: { name: string }, list: Card[], size: string) => {
  const narrow = narrowOf(size);
  return page(list.map((c) => `<section class="card"><div class="head"><div><h1>${esc(f.name)}</h1><h2>জব কার্ড</h2><div class="code">${esc(c.code)}</div></div><img class="qr" src="${c.qr}"></div>
<table class="grid"><tr><td>পণ্য</td><td><b>${esc(c.product)}</b></td>${narrow ? "</tr><tr>" : ""}<td>পরিমাণ</td><td><b>${digits(c.qty)} ${esc(c.unit)}</b></td></tr><tr><td>সাইজ ও রং</td><td>${digits([c.size && bn(c.size), c.color].filter(Boolean).join(", ") || "—")}</td>${narrow ? "</tr><tr>" : ""}<td>ডেলিভারি</td><td>${c.dueDate ? digits(d(c.dueDate)) : "—"}${c.order ? ` <span class="m">(${esc(c.order)})</span>` : ""}</td></tr></table>
<table class="grid"><thead><tr><th>ধাপ</th>${narrow ? "" : "<th>তারিখ</th><th>শ্রমিক</th>"}<th class="n">ভালো</th><th class="n">বাতিল</th></tr></thead>${c.steps.map((s) => `<tr class="step"><td>${esc(s)}</td>${narrow ? "" : "<td></td><td></td>"}<td></td><td></td></tr>`).join("")}</table>
${c.materials.length ? `<table class="grid"><thead><tr><th>যে মাল লাগবে (স্বাভাবিক অপচয়সহ)</th><th class="n">পরিমাণ</th></tr></thead>${c.materials.map((m) => `<tr><td>${esc(m.name)}</td><td class="n">${digits(m.qty)} ${esc(m.unit)}</td></tr>`).join("")}</table>` : ""}</section>`).join(""),
  narrow ? ".card{padding-bottom:10px;border-bottom:1px dashed #000}.qr{width:34%}.head img{max-width:34%}.code{font-size:22px;font-weight:700}table{margin-bottom:6px}.step td{height:26px}" : `.card{break-inside:avoid;break-after:page}.card:last-child{break-after:auto}.qr{width:34mm;max-width:34mm!important;max-height:34mm!important}.code{font-size:26px;font-weight:700}table{margin-bottom:12px}.step td{height:${size === "a5" ? 24 : 34}px}`);
};
