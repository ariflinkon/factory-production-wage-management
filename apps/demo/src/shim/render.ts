/** ডেমোতে Chromium নেই: PDF-এর জায়গায় একই কাগজটি নতুন ট্যাবে খোলে, সেখান থেকেই ছাপা বা PDF করা যায় */
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const digits = (s: string) => esc(s).replace(/[০-৯]/g, (d) => `<i>${d}</i>`);
const self = globalThis as any;
export const page = (body: string, style = "") => `<!doctype html><html lang="bn"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>কাগজ</title><style>@font-face{font-family:"Anek Bangla";font-weight:100 800;src:url(${self.location ? new URL("font.woff2", self.location.href).href : ""}) format("woff2")}
*{box-sizing:border-box;margin:0}body{font:13px/1.45 "Anek Bangla",sans-serif;color:#1A2027;-webkit-print-color-adjust:exact}i{font-style:normal;display:inline-block;width:.77em;text-align:center}
table{border-collapse:collapse;width:100%}th,td{padding:3px 6px;text-align:left;vertical-align:top}th{font-weight:600}.n{text-align:right;white-space:nowrap}h1{font-size:19px;font-weight:700}h2{font-size:15px;font-weight:600}.m{color:#5B6670}
.grid td,.grid th{border:1px solid #9AA5AE}.grid thead th{background:#EDEFF1}.grid thead{display:table-header-group}tr{break-inside:avoid}.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #263340;padding-bottom:6px;margin-bottom:8px}.head img{max-height:44px;max-width:150px}
.total td{border-top:2px solid #263340;font-weight:700;font-size:15px}${style}</style><body>${body}`;
const sheet = (html: string, css: string) => new TextEncoder().encode(html.replace("</style>", `@media screen{html{background:#DDE1E4;padding:56px 12px 24px}body{background:#fff;margin:0 auto!important;box-shadow:0 1px 6px #0003;${css}}#print{position:fixed;top:10px;left:50%;transform:translateX(-50%);background:#C2480A;color:#fff;border:0;border-radius:8px;padding:9px 18px;font:600 15px "Anek Bangla",sans-serif;cursor:pointer}}@media print{#print{display:none}}</style>`).replace("<body>", `<body><button id="print" onclick="print()">ছাপান বা PDF করুন</button>`));
export const pdf = async (html: string, o: { format?: "A4" | "A5"; landscape?: boolean; numbers?: boolean } = {}) => { const a5 = o.format === "A5", w = a5 ? (o.landscape ? 210 : 148) : o.landscape ? 297 : 210; return sheet(html.replace("</style>", `@page{size:${o.format ?? "A4"} ${o.landscape ? "landscape" : "portrait"};margin:10mm}</style>`), `width:${w}mm;max-width:100%;padding:10mm;overflow-x:auto`); };
export const roll = async (html: string, mm: 58 | 80) => sheet(html.replace("</style>", `@page{size:${mm}mm auto;margin:0}</style>`), `width:${mm === 58 ? 192 : 288}px`);
export const png = roll;
export const escpos = async (): Promise<Uint8Array> => { throw new Error("no printer in the demo"); };
export const pdfResponse = (b: Uint8Array) => new Response(b as any, { headers: { "Content-Type": "text/html; charset=utf-8" } });
export const closeBrowser = async () => undefined;
