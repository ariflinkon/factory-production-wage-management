"use client";
import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button, day, Empty, n, qtyText, t, Taka } from "@k/ui";
import { shareLink } from "@/lib/api";
import { Show, useCan, useGet } from "@/lib/hooks";
import { Page } from "@/lib/page";
import { PrintDialog } from "@/lib/parts";
export default function Quotes() {
  const q = useGet<any[]>("/api/quotes"), can = useCan(), [p, setP] = useState<any>(null), add = <Link className="btn" href="/quotes/edit"><Plus size={20} />{t("নতুন দাম হিসাব", "New price")}</Link>;
  return <Page title={t("দাম হিসাব", "Price quote")} help={t("অর্ডার নেওয়ার আগে খরচ আর লাভ মিলিয়ে দাম বের করুন, তারপর ক্রেতাকে কোটেশন দিন। কোটেশনে শুধু দাম থাকে, খরচ বা লাভ থাকে না।", "Work out the price before taking an order and give the buyer a quotation. It shows only the price, never cost or profit.")} actions={add}><Show q={q}>{(l) => l.length ? <section className="sheet pad0"><ul className="list">{l.map((v) => <li key={v.id}><div className="item wrap"><span className="grow"><b>{v.partyName}</b><span className="small muted">{t(`কোটেশন ${n(v.no)}`, `Quotation ${v.no}`)}, {day(v.date)}, {v.data.product}, {qtyText(v.data.qtyM)} {v.data.unit}</span><span className="small">{t("খরচ", "Cost")} <Taka v={v.cost} />, {t("লাভ", "profit")} <Taka v={v.data.profit} /></span></span><span className="right"><Taka v={v.price} /><br /><span className="small muted">{t("প্রতিটি", "each")}</span></span><span className="row"><Button kind="line" onClick={() => setP(v)}>{t("ছাপুন বা পাঠান", "Print or send")}</Button>{can("sales.write") && v.productId && <Link className="btn line" href={`/orders/edit?quote=${v.id}`}>{t("অর্ডার বানান", "Make order")}</Link>}</span></div></li>)}</ul></section> : <Empty title={t("এখনো কোনো দাম হিসাব নেই", "No quotes yet")}>{t("ক্রেতা দাম জানতে চাইলে এখান থেকে বের করুন।", "Work out a price here when a buyer asks.")}</Empty>}</Show>
    {p && <PrintDialog small={false} title={t(`কোটেশন ${n(p.no)}`, `Quotation ${p.no}`)} path={`/api/quotes/${p.id}/file`} name="quotation.pdf" close={() => setP(null)} share={() => shareLink("quotation", p.id, t(`${p.partyName}, আপনার কোটেশন:`, `${p.partyName}, your quotation:`))} />}</Page>;
}
