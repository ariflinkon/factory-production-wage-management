"use client";
import { CheckCircle2 } from "lucide-react";
import { Button, day, Empty, Note, t, Tag } from "@k/ui";
import { outbox, useOutbox } from "@/lib/outbox";
import { ago, Page } from "@/lib/page";
export default function Outbox() {
  const o = useOutbox(), l = [...o.entries].reverse();
  return <Page back="/work" title={t("পাঠানোর তালিকা", "Entries on this device")} actions={o.waiting > 0 && <Button busy={o.busy} onClick={() => outbox.flush()}>{t("এখন পাঠান", "Send now")}</Button>}>
    {o.stopped && <Note tone="bad">{o.stopped}</Note>}
    {l.length ? <section className="sheet pad0"><ul className="list">{l.map((e) => <li key={e.id}><div className="item"><span className="grow"><b>{e.label}</b><span className="small muted">{day(e.data.date)}, {t(`${ago(new Date(e.at))} আগে লেখা`, `written ${ago(new Date(e.at))} ago`)}{e.why && <><br />{e.why}</>}</span></span><Tag tone={e.state === "phone" ? "wait" : e.state === "sent" ? "done" : "bad"}>{e.state === "phone" ? t("ফোনে আছে", "On this device") : e.state === "sent" ? t("পাঠানো হয়েছে", "Sent") : t("যাচাই দরকার", "Needs review")}</Tag>{e.state !== "phone" && <Button kind="plain" onClick={() => outbox.dismiss(e.id)}>{t("সরান", "Clear")}</Button>}</div></li>)}</ul></section> : <Empty icon={<CheckCircle2 size={44} />} title={t("সব পাঠানো হয়েছে", "Everything is sent")}>{t("নেট ছাড়া লেখা হাজিরা ও কাজ এখানে দেখাবে।", "Attendance and work written offline show here.")}</Empty>}</Page>;
}
