"use client";
import { FileSpreadsheet, Printer } from "lucide-react";
import { Button, day, n, Note, Qty, Rate, t, Taka } from "@k/ui";
import { fail, openFile } from "./api";
import { Show, useGet } from "./hooks";
const Cell = ({ v, k }: { v: any; k?: string }) => (v === null || v === undefined || v === "" ? null : k === "taka" ? <Taka v={v} /> : k === "qty" ? <Qty v={v} /> : k === "rate" ? <Rate v={v} /> : k === "int" ? <>{n(v)}</> : k === "pct" ? <>{n((v / 100).toFixed(1))}%</> : k === "date" ? <>{day(v)}</> : <>{String(v)}</>);
/** রেজিস্টার ও রিপোর্ট: একই তালিকা পর্দায়, PDF ও Excel-এ */
export function SheetView({ path, name, empty }: { path: string; name: string; empty?: string }) {
  const q = useGet<any>(path), sep = path.includes("?") ? "&" : "?";
  return <Show q={q}>{(s) => <><div className="row"><Button kind="line" icon={<Printer size={18} />} disabled={!s.rows.length} onClick={() => openFile(`${path}${sep}format=pdf`, `${name}.pdf`).catch(fail)}>{t("প্রিন্ট / PDF", "Print / PDF")}</Button><Button kind="line" icon={<FileSpreadsheet size={18} />} disabled={!s.rows.length} onClick={() => openFile(`${path}${sep}format=xlsx`, `${name}.xlsx`).catch(fail)}>Excel</Button></div>
    {s.rows.length ? <section className="sheet pad0"><h2>{s.title}</h2>{s.note && <p className="small muted" style={{ padding: "4px 16px" }}>{s.note}</p>}<div className="tw"><table className="t"><thead><tr>{s.cols.map((c: any) => <th key={c.key} className={c.kind && !["text", "date"].includes(c.kind) ? "n" : ""}>{c.label}</th>)}</tr></thead><tbody>{s.rows.slice(0, 500).map((r: any, i: number) => <tr key={i}>{s.cols.map((c: any) => <td key={c.key} className={c.kind && !["text", "date"].includes(c.kind) ? "n" : ""}><Cell v={r[c.key]} k={c.kind} /></td>)}</tr>)}</tbody>{Object.keys(s.totals ?? {}).length > 0 && <tfoot><tr>{s.cols.map((c: any, i: number) => <td key={c.key} className={c.total ? "n" : ""}>{c.total ? <Cell v={s.totals[c.key]} k={c.kind} /> : i ? "" : t("মোট", "Total")}</td>)}</tr></tfoot>}</table></div>{s.rows.length > 500 && <Note>{t(`পর্দায় প্রথম ৫০০টি। পুরো ${n(s.rows.length)}টি Excel বা PDF-এ আছে।`, `First 500 shown. All ${s.rows.length} are in the Excel and PDF.`)}</Note>}</section> : <Note>{empty ?? t("এই তারিখে কিছু নেই। তারিখ বদলে দেখুন।", "Nothing for these dates. Try others.")}</Note>}</>}</Show>;
}
