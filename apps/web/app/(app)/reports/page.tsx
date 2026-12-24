"use client";
import { useEffect, useState } from "react";
import { addMonths, monthEnd } from "@k/core";
import { Field, Input, Note, Pick, t } from "@k/ui";
import { Show, todayDhaka, useGet } from "@/lib/hooks";
import { Page } from "@/lib/page";
import { SheetView } from "@/lib/sheet";
const EN: Record<string, string> = { month: "Monthly profit and loss", order: "Profit by order", product: "Profit by product", buyer: "Profit by buyer", unit: "Profit by unit", dues: "Buyers' dues by age", worker: "Worker output", waste: "Material waste", stuck: "Where work waits", wages: "Wage money for next week", check: "Books check" };
export default function Reports() {
  const today = todayDhaka(), first = today.slice(0, 8) + "01", last = addMonths(first, -1), q = useGet<any[]>("/api/reports"), [kind, set] = useState<string | null>(null), [d, setD] = useState<[string, string]>([first, today]);
  useEffect(() => { const k = new URLSearchParams(location.search).get("kind"); if (k) set(k); }, []);
  return <Page title={t("রিপোর্ট", "Reports")} help={t("প্রতিটি রিপোর্টের ওপরে সূত্র লেখা আছে। 'খাতার মিল' রিপোর্টে সব যোগফল মূল খাতার সঙ্গে মেলানো হয়।", "Each report shows its formula. 'Books check' compares every total with the ledger.")}><Show q={q}>{(l) => { const r = l.find((x) => x.key === kind) ?? l[0]; if (!r) return <Note>{t("আপনার জন্য কোনো রিপোর্ট চালু নেই।", "No reports are open to you.")}</Note>; return <>
    <Pick options={l.map((x) => [x.key, t(x.title, EN[x.key] ?? x.title)] as const)} value={r.key} onChange={set} />
    {r.range && <><Pick options={[["m", t("এ মাস", "This month")], ["l", t("গত মাস", "Last month")], ["q", t("তিন মাস", "Three months")]]} value={d[0] === first && d[1] === today ? "m" : d[0] === last && d[1] === monthEnd(last) ? "l" : d[0] === addMonths(first, -2) ? "q" : undefined} onChange={(v) => setD(v === "m" ? [first, today] : v === "l" ? [last, monthEnd(last)] : [addMonths(first, -2), today])} /><div className="cols" style={{ maxWidth: 460 }}><Field label={t("থেকে", "From")}><Input type="date" value={d[0]} onChange={(e) => e.target.value && setD([e.target.value, d[1]])} /></Field><Field label={t("পর্যন্ত", "To")}><Input type="date" value={d[1]} onChange={(e) => e.target.value && setD([d[0], e.target.value])} /></Field></div></>}
    <SheetView key={r.key} path={`/api/reports/${r.key}${r.range ? `?from=${d[0]}&to=${d[1]}` : ""}`} name={r.key} empty={r.range ? undefined : t("এখন দেখানোর কিছু নেই।", "Nothing to show now.")} /></>; }}</Show></Page>;
}
