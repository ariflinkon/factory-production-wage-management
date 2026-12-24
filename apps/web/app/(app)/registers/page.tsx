"use client";
import { useState } from "react";
import { addDays, addMonths, monthEnd } from "@k/core";
import { Field, Input, Pick, t } from "@k/ui";
import { todayDhaka } from "@/lib/hooks";
import { Page } from "@/lib/page";
import { SheetView } from "@/lib/sheet";
const KINDS = () => [["worker", t("শ্রমিক", "Workers")], ["wage", t("মজুরি", "Wages")], ["attendance", t("হাজিরা", "Attendance")], ["overtime", t("ওভারটাইম", "Overtime")], ["leave", t("ছুটি", "Leave")], ["advance", t("অগ্রিম", "Advances")], ["fine", t("জরিমানা ও কর্তন", "Fines and cuts")]] as [string, string][];
export default function Registers() {
  const today = todayDhaka(), first = today.slice(0, 8) + "01", [kind, set] = useState("wage"), [d, setD] = useState<[string, string]>([first, today]), last = addMonths(first, -1);
  return <Page title={t("রেজিস্টার", "Registers")} help={t("পরিদর্শনে বা নিজের খাতার জন্য এখান থেকে ছাপুন। শ্রম আইনের ফরমের সঙ্গে ঘরগুলো মিলিয়ে নিন।", "Print these for inspections or your own files. Compare them with the current legal forms.")}><Pick options={KINDS()} value={kind} onChange={set} /><div className="row"><Pick options={[["m", t("এ মাস", "This month")], ["l", t("গত মাস", "Last month")], ["y", t("এক বছর", "One year")]]} value={d[0] === first ? "m" : d[0] === last && d[1] === monthEnd(last) ? "l" : undefined} onChange={(v) => setD(v === "m" ? [first, today] : v === "l" ? [last, monthEnd(last)] : [addDays(addMonths(today, -12), 1), today])} /></div><div className="cols" style={{ maxWidth: 460 }}><Field label={t("থেকে", "From")}><Input type="date" value={d[0]} onChange={(e) => e.target.value && setD([e.target.value, d[1]])} /></Field><Field label={t("পর্যন্ত", "To")}><Input type="date" value={d[1]} onChange={(e) => e.target.value && setD([d[0], e.target.value])} /></Field></div><SheetView path={`/api/registers/${kind}?from=${d[0]}&to=${d[1]}`} name={kind} /></Page>;
}
