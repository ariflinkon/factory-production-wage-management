"use client";
import { useEffect, useState } from "react";
import { mulDiv } from "@k/core";
import { Button, day, Failed, Loading, n, Note, qtyText, t, Taka, taka } from "@k/ui";
import { ApiError, call, fail, offline, openFile } from "@/lib/api";
import { SlipLines } from "@/lib/slip";
/** শেয়ার করা স্লিপ, চালান বা বিল */
export default function Shared() {
  const [d, set] = useState<any>(null), [err, setErr] = useState<ApiError | null>(null), [token, setToken] = useState("");
  const load = async (k: string) => { try { set(await call("POST", "/api/public/slip", { token: k })); setErr(null); } catch (e) { setErr(e as ApiError); } };
  useEffect(() => { const k = location.hash.slice(1); setToken(k); void load(k); }, []);
  if (err) return <main className="center"><Failed offline={offline(err)} message={err.message} retry={offline(err) ? () => load(token) : undefined} /></main>;
  if (!d) return <main className="center"><Loading /></main>;
  const pdf = <Button kind="line" onClick={() => openFile("/api/public/slip", `${d.kind ?? "slip"}.pdf`, { token, file: true }).catch(fail)}>{t("PDF নামান", "Download PDF")}</Button>, head = <div className="row">{d.factory.logo && <img src={d.factory.logo} alt="" height={44} />}<b>{d.factory.name}</b></div>;
  if (d.doc) return <main className="center">{head}<Doc kind={d.kind} d={d.doc} />{pdf}</main>;
  const s = d.slip;
  return <main className="center">{head}<div><h1>{t("মজুরি স্লিপ", "Wage slip")}</h1><p>{s.worker.name} ({n(s.worker.code)}), {day(s.from)} – {day(s.to)}</p></div><section className="sheet pad0"><SlipLines s={s} /></section>{pdf}</main>;
}
const more = (l: any) => [l.size && n(l.size), l.color].filter(Boolean).join(", ");
function Doc({ kind, d }: { kind: string; d: any }) {
  const lines = d.lines ?? [{ name: d.product, unit: d.unit, size: d.size, qtyM: d.qtyM, price: d.price }], priced = kind !== "delivery";
  return <><div><h1>{kind === "invoice" ? t("বিল", "Bill") : kind === "delivery" ? t("ডেলিভারি চালান", "Delivery challan") : t("কোটেশন", "Quotation")} {n(d.no)}</h1><p>{d.party?.name ?? d.partyName}, {day(d.date)}</p>{d.cancelled && <Note tone="bad">{t("এটি বাতিল হয়েছে।", "This has been cancelled.")}</Note>}</div>
    <section className="sheet pad0"><table className="t"><tbody>{lines.map((l: any, i: number) => <tr key={i}><td><b>{l.name}</b><br /><span className="small muted">{[more(l), `${qtyText(l.qtyM)} ${l.unit}${priced ? ` × ${taka(l.price)}` : ""}`].filter(Boolean).join(", ")}</span></td>{priced && <td className="n"><Taka v={mulDiv(l.qtyM, l.price, 1000)} /></td>}</tr>)}{priced && d.discount > 0 && <tr><td>{t("ছাড়", "Discount")}</td><td className="n"><Taka v={-d.discount} /></td></tr>}{priced && d.vat > 0 && <tr><td>VAT</td><td className="n"><Taka v={d.vat} /></td></tr>}</tbody>{priced && <tfoot><tr><td>{t("মোট", "Total")}</td><td className="n"><Taka v={d.total} /></td></tr></tfoot>}</table></section>
    {d.balance > 0 && !d.cancelled && <p>{t("আপনার কাছে মোট বাকি", "Your total due")} <b><Taka v={d.balance} /></b></p>}{d.dueDate && <p>{t("টাকা দেওয়ার শেষ তারিখ", "Payment due")} {day(d.dueDate)}</p>}{kind === "quotation" && d.days && <p>{t(`এই দাম ${n(d.days)} দিন পর্যন্ত ঠিক থাকবে।`, `This price holds for ${d.days} days.`)}</p>}{d.note && <p>{d.note}</p>}</>;
}
