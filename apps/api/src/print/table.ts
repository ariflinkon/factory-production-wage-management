import ExcelJS from "exceljs";
import { formatQty, formatRate, formatTaka, bn } from "@k/core";
import { digits, esc, page, pdf, pdfResponse } from "./render.ts";
export type Kind = "text" | "taka" | "qty" | "rate" | "int" | "date" | "pct";
export interface Col { key: string; label: string; kind?: Kind; total?: boolean; width?: number }
export interface Sheet { title: string; sub?: string; cols: Col[]; rows: Record<string, any>[]; note?: string; factory: string; landscape?: boolean }
export const show = (v: any, k: Kind = "text") => (v === null || v === undefined || v === "" ? "" : k === "taka" ? formatTaka(Number(v)) : k === "qty" ? formatQty(Number(v)) : k === "rate" ? formatRate(Number(v)) : k === "int" ? bn(v) : k === "pct" ? bn((Number(v) / 100).toFixed(1)) + "%" : k === "date" ? bn(String(v).split("-").reverse().join("/")) : String(v));
const right = (k?: Kind) => !!k && !["text", "date"].includes(k);
const totals = (s: Sheet) => Object.fromEntries(s.cols.filter((c) => c.total).map((c) => [c.key, s.rows.reduce((a, r) => a + Number(r[c.key] ?? 0), 0)]));
export function tableHtml(s: Sheet) {
  const t = totals(s), has = s.cols.some((c) => c.total);
  return page(`<div class="head"><div><h1>${esc(s.factory)}</h1><h2>${esc(s.title)}</h2>${s.sub ? `<div class="m">${digits(s.sub)}</div>` : ""}</div></div>
<table class="grid"><thead><tr>${s.cols.map((c) => `<th class="${right(c.kind) ? "n" : ""}">${esc(c.label)}</th>`).join("")}</tr></thead><tbody>${s.rows.map((r) => `<tr>${s.cols.map((c) => `<td class="${right(c.kind) ? "n" : ""}">${digits(show(r[c.key], c.kind))}</td>`).join("")}</tr>`).join("")}</tbody>
${has ? `<tr class="total">${s.cols.map((c, i) => `<td class="${right(c.kind) ? "n" : ""}">${c.total ? digits(show(t[c.key], c.kind)) : i ? "" : "মোট"}</td>`).join("")}</tr>` : ""}</table>${s.note ? `<p class="m" style="margin-top:8px">${esc(s.note)}</p>` : ""}`, s.cols.length > 9 ? "body{font-size:11px}" : "");
}
/** Excel-এ সংখ্যা সংখ্যাই থাকে, যাতে যোগ করা যায়। "=" দিয়ে শুরু লেখা যেন সূত্র না হয়। */
export async function xlsx(sheets: Sheet[]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.title.replace(/[*?:\\/[\]]/g, " ").slice(0, 31));
    ws.addRow([s.factory]); ws.addRow([s.title + (s.sub ? " · " + s.sub : "")]); ws.addRow(s.cols.map((c) => c.label)).font = { bold: true };
    const val = (v: any, k?: Kind) => (v === null || v === undefined ? null : k === "taka" ? Number(v) / 100 : k === "qty" ? Number(v) / 1000 : k === "rate" ? Number(v) / 10_000 : k === "int" ? Number(v) : k === "pct" ? Number(v) / 10_000 : /^[=+\-@]/.test(String(v)) ? "'" + v : String(v));
    for (const r of s.rows) ws.addRow(s.cols.map((c) => val(r[c.key], c.kind)));
    if (s.cols.some((c) => c.total)) { const t = totals(s); ws.addRow(s.cols.map((c, i) => (c.total ? val(t[c.key], c.kind) : i ? null : "মোট"))).font = { bold: true }; }
    s.cols.forEach((c, i) => { const col = ws.getColumn(i + 1); col.width = c.width ?? (right(c.kind) ? 14 : 22); if (c.kind === "taka") col.numFmt = "#,##0.00"; if (c.kind === "rate") col.numFmt = "#,##0.00##"; if (c.kind === "pct") col.numFmt = "0.0%"; });
    ws.views = [{ state: "frozen", ySplit: 3 }];
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
export async function sheetResponse(s: Sheet, format: string | undefined, name: string): Promise<unknown> {
  if (format === "xlsx") return xlsxResponse(await xlsx([s]), name);
  if (format === "pdf") return pdfResponse(await pdf(tableHtml(s), { landscape: s.landscape ?? s.cols.length > 7 }), name);
  return { ...s, totals: totals(s) };
}
export const xlsxResponse = (b: Uint8Array, name: string) => new Response(b as any, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}.xlsx"`, "Cache-Control": "private, no-store" } });
