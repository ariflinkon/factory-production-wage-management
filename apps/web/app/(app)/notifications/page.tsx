"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BellOff } from "lucide-react";
import { Button, Checkbox, Empty, n, Note, t } from "@k/ui";
import { call } from "@/lib/api";
import { Show, useBusy, useGet, useMe } from "@/lib/hooks";
import { isApp } from "@/lib/native";
import { Page } from "@/lib/page";
import { registerPush } from "@/lib/push";
const KINDS: [string, () => string][] = [["summary", () => t("দিনের সামারি", "Daily summary")], ["review", () => t("যাচাই দরকার", "Needs review")], ["correction", () => t("কাজ সংশোধন বা বাতিল", "Work corrected")], ["rate", () => t("রেট বদল", "Rate changes")], ["advance", () => t("অগ্রিমের অনুরোধ", "Advance requests")], ["big_advance", () => t("বড় অগ্রিম", "Large advances")], ["wage", () => t("মজুরি", "Wages")], ["dispute", () => t("শ্রমিকের অভিযোগ", "Worker complaints")], ["cash", () => t("ক্যাশ ও চেক", "Cash and cheques")], ["package", () => t("প্যাকেজের মেয়াদ", "Package term")]];
export default function Notifications() {
  const q = useGet<any[]>("/api/notifications"), c = useGet<Record<string, boolean>>("/api/notifications/choices"), { reload } = useMe(), { run } = useBusy(), [ok, setOk] = useState(true);
  useEffect(() => { void call("POST", "/api/notifications/read").then(reload).catch(() => undefined); }, []); // eslint-disable-line
  return <Page title={t("বার্তা", "Notifications")}>
    {isApp() && ok && <section className="sheet stack"><p>{t("অ্যাপ বন্ধ থাকলেও অনুমোদন, বড় অগ্রিম ও দিনের সামারি জানাতে ফোনের notification লাগে।", "Notifications tell you about approvals, large advances and the daily summary even when the app is closed.")}</p><Button kind="line" onClick={async () => setOk(!(await registerPush(true)))}>{t("ফোনে জানান", "Turn on notifications")}</Button></section>}
    <Show q={q}>{(l) => (l.length ? <section className="sheet pad0"><ul className="list">{l.map((m) => <li key={m.id}><Link className="item" href={m.link ?? "/"}><span className="grow"><b>{m.title}</b>{m.body}<br /><span className="small muted">{n(new Date(new Date(m.at).getTime() + 6 * 3_600_000).toISOString().slice(0, 16).replace("T", " "))}</span></span></Link></li>)}</ul></section> : <Empty icon={<BellOff size={40} />} title={t("কোনো বার্তা নেই", "No notifications")}>{t("অনুমোদন, যাচাই বা দিনের সামারি এলে এখানে দেখাবে।", "Approvals, reviews and summaries show here.")}</Empty>)}</Show>
    {c.data && <section className="sheet"><h2>{t("কোনগুলো চান", "Which ones you want")}</h2>{KINDS.map(([k, l]) => <Checkbox key={k} label={l()} checked={c.data![k] !== false} onChange={(v) => run("c", async () => { await call("PUT", "/api/notifications/choices", { choices: { ...c.data, [k]: v } }); await c.reload(); })} />)}<Note>{t("কোন সময় বার্তা যাবে না, সেটি সেটিংসে।", "Quiet hours are in Settings.")}</Note></section>}</Page>;
}
