"use client";
import { useState } from "react";
import Link from "next/link";
import { FileSpreadsheet, IdCard, UserPlus, Users } from "lucide-react";
import { Button, Checkbox, Empty, n, t, Taka, Tag } from "@k/ui";
import { fail, openFile } from "@/lib/api";
import { Show, useBusy, useCan, useGet } from "@/lib/hooks";
import { fold, Page, Photo, SearchBox } from "@/lib/page";
import { TYPE, word } from "@/lib/words";
export default function Workers() {
  const [all, setAll] = useState(false), [s, set] = useState(""), can = useCan(), { busy, run } = useBusy(), q = useGet<any[]>(`/api/workers${all ? "?all=1" : ""}`), teams = useGet<any[]>("/api/teams"), team = (id: string) => teams.data?.find((x) => x.id === id)?.name;
  return <Page title={t("শ্রমিক", "Workers")} help={t("নতুন শ্রমিকের শুধু নাম দিলেই কাজ শুরু করা যায়। NID, ছবি, মোবাইল পরে দিলেও চলে।", "A name is enough to start. Add NID, photo and mobile later.")} actions={can("worker.write") && <><Link className="btn" href="/workers/edit"><UserPlus size={20} />{t("নতুন শ্রমিক", "Add worker")}</Link><Link className="btn line" href="/workers/import"><FileSpreadsheet size={20} />{t("Excel থেকে তুলুন", "Import Excel")}</Link></>}>
    <Show q={q}>{(l) => { const f = l.filter((w) => !s || fold(`${w.name} ${w.nameEn ?? ""} ${w.code} ${w.designation ?? ""}`).includes(fold(s))); return !l.length ? <Empty icon={<Users size={44} />} title={t("এখনো কোনো শ্রমিক নেই", "No workers yet")} action={can("worker.write") && <Link className="btn" href="/workers/edit">{t("প্রথম শ্রমিক যোগ করুন", "Add the first worker")}</Link>}>{t("শ্রমিক যোগ করলেই হাজিরা ও কাজ লেখা যাবে।", "Once added, you can record attendance and work.")}</Empty> : <>
      <div className="row"><div className="grow" style={{ minWidth: 200 }}><SearchBox value={s} onChange={set} /></div><Checkbox label={t("চলে যাওয়াদেরও", "Include left")} checked={all} onChange={setAll} /></div>
      <section className="sheet pad0"><ul className="list">{f.map((w) => <li key={w.id}><Link className="item" href={`/workers/view?id=${w.id}`}>{w.photo && l.length <= 40 ? <Photo id={w.photo} size={44} name={w.name} /> : <Photo id={null} size={44} name={w.name} />}<span className="grow"><b>{w.name}</b><span className="muted small">{[n(w.code), w.designation, team(w.teamId), w.wageType && word(TYPE, w.wageType)].filter(Boolean).join(" · ")}</span></span>{w.status !== "active" ? <Tag>{t("চলে গেছে", "Left")}</Tag> : w.due ? <span className="right small"><span className="muted">{w.due > 0 ? t("পাবে", "Owed") : t("বাড়তি দেওয়া", "Overpaid")}</span><br /><Taka v={w.due} /></span> : null}</Link></li>)}</ul>{!f.length && <p style={{ padding: 16 }} className="muted">{t("এই নামে কেউ নেই।", "No one matches.")}</p>}</section>
      {can("worker.write") && <Button kind="line" icon={<IdCard size={20} />} busy={busy === "card"} onClick={() => run("card", () => openFile("/api/print/cards", "id-cards.pdf").catch(fail))}>{t("সবার পরিচয়পত্র প্রিন্ট", "Print all ID cards")}</Button>}</>; }}</Show></Page>;
}
