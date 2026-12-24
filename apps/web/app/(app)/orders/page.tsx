"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, ShoppingCart } from "lucide-react";
import { day, Empty, n, qtyText, t, Tabs, Taka, Tag } from "@k/ui";
import { Show, useCan, useGet } from "@/lib/hooks";
import { fold, Page, SearchBox, useGo } from "@/lib/page";
import { Bar } from "@/lib/parts";
import { ORDER, tone, word } from "@/lib/words";
export default function Orders() {
  const can = useCan(), go = useGo(), [tab, setTab] = useState<"live" | "old">("live"), [s, setS] = useState(""), q = useGet<any[]>(`/api/orders?status=${tab}`);
  useEffect(() => { if (new URLSearchParams(location.search).has("new")) go("/orders/edit"); }, []);
  const add = can("sales.write") && <Link className="btn" href="/orders/edit"><Plus size={20} />{t("নতুন অর্ডার", "New order")}</Link>;
  return <Page title={t("অর্ডার", "Orders")} help={t("দেরির ঝুঁকি ধরা হয় এভাবে: বাকি পিস ÷ গত ৭ দিনের গড় দৈনিক উৎপাদন। যত দিন লাগবে তা বাকি কর্মদিবসের চেয়ে বেশি হলে লাল দেখাবে।", "Delay risk: pieces left ÷ the 7-day daily average, compared with the working days left.")} actions={add}>
    <Tabs options={[["live", t("চালু", "Open")], ["old", t("শেষ ও বাতিল", "Closed")]]} value={tab} onChange={setTab} />
    <Show q={q}>{(l) => { const rows = l.filter((o) => !s || fold(`${o.code} ${o.party} ${o.products.join(" ")}`).includes(fold(s))); return !l.length ? <Empty icon={<ShoppingCart size={44} />} title={tab === "live" ? t("কোনো চালু অর্ডার নেই", "No open orders") : t("এখনো কোনো অর্ডার শেষ হয়নি", "No closed orders")} action={tab === "live" && add}>{tab === "live" ? t("ক্রেতা, পণ্য ও ডেলিভারির তারিখ লিখলে দেরির ঝুঁকি আগেই জানা যাবে।", "Enter the buyer, products and delivery date to see delay risk early.") : null}</Empty> : <>{l.length > 8 && <SearchBox value={s} onChange={setS} placeholder={t("ক্রেতা, পণ্য বা কোড", "Buyer, product or code")} />}<section className="sheet pad0"><ul className="list">{rows.map((o) => <li key={o.id}><Link className="item" href={`/orders/view?id=${o.id}`}><span className="grow"><b>{o.party}</b><span className="small muted">{o.code}, {o.products.join(", ")}</span>{o.doneM !== null && <span style={{ display: "block", marginTop: 6 }}><Bar v={o.doneM} of={o.qtyM} /><span className="small">{t(`${qtyText(o.doneM)} হয়েছে, মোট ${qtyText(o.qtyM)}`, `${qtyText(o.doneM)} of ${qtyText(o.qtyM)} done`)}</span></span>}</span><span className="right">{o.dueDate && <span className="small">{day(o.dueDate)}</span>}<br />{o.late ? <Tag tone="bad">{t("দেরির ঝুঁকি", "At risk")}</Tag> : <Tag tone={tone(ORDER, o.status)}>{word(ORDER, o.status)}</Tag>}{o.total !== undefined && <><br /><Taka v={o.total} /></>}</span></Link></li>)}</ul></section>{!rows.length && <p className="muted">{t("মিল নেই।", "No match.")}</p>}<p className="small muted">{t(`মোট ${n(rows.length)}টি অর্ডার`, `${rows.length} orders`)}</p></>; }}</Show></Page>;
}
