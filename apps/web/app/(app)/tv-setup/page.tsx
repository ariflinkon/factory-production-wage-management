"use client";
import { useState } from "react";
import { ExternalLink, Plus, Tv } from "lucide-react";
import { ask, Button, Dialog, Empty, Field, Input, Note, t } from "@k/ui";
import { call } from "@/lib/api";
import { Show, useBusy, useGet } from "@/lib/hooks";
import { ago, Page } from "@/lib/page";
import { UnitField } from "@/lib/parts";
export default function TvSetup() {
  const q = useGet<any[]>("/api/tv"), [open, setOpen] = useState(false), { busy, run } = useBusy(), [url, setUrl] = useState<string | null>(null), add = <Button icon={<Plus size={20} />} onClick={() => setOpen(true)}>{t("TV যোগ করুন", "Add a TV")}</Button>;
  return <Page title={t("ফ্লোরের TV", "Floor TV")} help={t("TV-তে আজকের টার্গেট, অর্জন ও আটকে থাকা ধাপ দেখায়। কারও নাম, মজুরি বা তুলনা দেখায় না। হারানো বা বদলানো TV এখান থেকে বন্ধ করুন।", "The TV shows today's targets, output and stuck steps. It never shows names, wages or rankings. Turn off a lost TV here.")} actions={add}>
    {url && <Note tone="done">{t("এই কম্পিউটারের সঙ্গে TV লাগানো থাকলে লিংকটি খুলুন। লিংক আর দেখানো হবে না।", "If the TV is plugged into this computer, open the link. It will not be shown again.")} <a className="btn line" href={url} target="_blank" rel="noreferrer"><ExternalLink size={18} />{t("TV পর্দা খুলুন", "Open the TV screen")}</a></Note>}
    <Show q={q}>{(l) => l.length ? <section className="sheet pad0"><ul className="list">{l.map((v) => <li key={v.id}><div className="item"><span className="grow"><b>{v.label}</b><span className="small muted">{v.lastSeenAt ? t(`শেষ দেখা গেছে ${ago(v.lastSeenAt)} আগে`, `Last seen ${ago(v.lastSeenAt)} ago`) : t("এখনো চালু হয়নি", "Not opened yet")}</span></span><Button kind="danger" busy={busy === v.id} onClick={async () => { if (await ask(t(`"${v.label}" TV বন্ধ করবেন?`, `Turn off "${v.label}"?`), t("এক মিনিটের মধ্যে ওই পর্দায় আর কিছু দেখাবে না।", "The screen stops showing work within a minute."), undefined, true)) void run(v.id, async () => { await call("POST", `/api/tv/${v.id}/revoke`); await q.reload(); }, t("বন্ধ হয়েছে", "Turned off")); }}>{t("বন্ধ করুন", "Turn off")}</Button></div></li>)}</ul></section> : <Empty icon={<Tv size={44} />} title={t("কোনো TV যোগ করা নেই", "No TV yet")} action={add}>{t("ফ্লোরে একটি TV রাখলে সবাই আজকের টার্গেট ও কাজ দেখতে পাবে।", "Put a TV on the floor so everyone sees today's target and output.")}</Empty>}</Show>
    {open && <Add close={() => setOpen(false)} done={async (u: string | null) => { setOpen(false); setUrl(u); await q.reload(); }} />}</Page>;
}
function Add({ close, done }: any) {
  const [f, set] = useState<any>({ label: "", code: "", unitId: null }), { busy, run } = useBusy(), go = (code: string | null) => run(code ? "c" : "l", async () => { const r = await call("POST", "/api/tv", { label: f.label, unitId: f.unitId, code }); await done(code ? null : r.url); }, code ? t("TV চালু হয়েছে। কয়েক সেকেন্ডে পর্দা আসবে।", "The TV is on. The screen appears in a few seconds.") : undefined), host = typeof location === "undefined" ? "" : location.host;
  return <Dialog title={t("TV যোগ করুন", "Add a TV")} onClose={close}><Field label={t("কোথায় লাগবে", "Where is it")}><Input placeholder={t("যেমন: সেলাই ফ্লোর", "e.g. Sewing floor")} value={f.label} onChange={(e) => set({ ...f, label: e.target.value })} /></Field><UnitField label={t("কোন ইউনিটের কাজ দেখাবে", "Which unit's work")} value={f.unitId} onChange={(unitId) => set({ ...f, unitId })} />
    <p>{t("TV-র ব্রাউজারে এই ঠিকানা খুলুন:", "Open this address in the TV's browser:")} <b>{host}/tv</b></p><Field label={t("TV-তে দেখানো ৬ সংখ্যার কোড", "6-digit code shown on the TV")}><Input inputMode="numeric" maxLength={6} value={f.code} onChange={(e) => set({ ...f, code: e.target.value.replace(/[০-৯]/g, (c) => String("০১২৩৪৫৬৭৮৯".indexOf(c))).replace(/\D/g, "") })} /></Field><Button busy={busy === "c"} disabled={!f.label.trim() || f.code.length !== 6} onClick={() => go(f.code)}>{t("TV চালু করুন", "Turn on the TV")}</Button>
    <Button kind="line" busy={busy === "l"} disabled={!f.label.trim()} onClick={() => go(null)}>{t("এই কম্পিউটারেই TV লাগানো", "The TV is plugged into this computer")}</Button></Dialog>;
}
