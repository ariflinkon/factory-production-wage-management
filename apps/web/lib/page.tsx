"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, HelpCircle, MessageCircle, Search } from "lucide-react";
import { Button, Dialog, Input, t } from "@k/ui";
import { openWhatsApp } from "./api";
import { useMe } from "./hooks";
/** প্রতি পেজের মাথা: নাম, এক লাইনের নির্দেশনা, কাজের বাটন */
export function Page({ title, help, actions, back, children }: { title: ReactNode; help?: ReactNode; actions?: ReactNode; back?: string; children: ReactNode }) {
  const { me } = useMe(), [open, set] = useState(false);
  return <>{back && <Link className="back" href={back}><ArrowLeft size={18} />{t("ফিরে যান", "Back")}</Link>}<div className="page-head"><div className="grow"><h1>{title}{help && <button type="button" className="icon-btn" style={{ verticalAlign: "middle", width: 40, height: 40, color: "var(--ink-2)" }} aria-label={t("কীভাবে করবেন", "How it works")} onClick={() => set(true)}><HelpCircle size={20} /></button>}</h1></div>{actions && <div className="row no-print">{actions}</div>}</div><div className="stack">{children}</div>
    {open && <Dialog title={t("কীভাবে করবেন", "How it works")} onClose={() => set(false)}><div>{help}</div>{me.support.whatsapp && <Button kind="line" icon={<MessageCircle size={20} />} onClick={() => openWhatsApp(t(`সাহায্য চাই। কারখানা: ${me.factory.name}`, `I need help. Factory: ${me.factory.name}`), me.support.whatsapp)}>{t("WhatsApp-এ সাহায্য নিন", "Get help on WhatsApp")}</Button>}</Dialog>}</>;
}
/** বড় তালিকা থেকে বাছা: খোঁজা যায়, বড় চাপার জায়গা */
export function Chooser<T extends { id: string }>({ title, list, label, sub, onPick, onClose, find }: { title: string; list: T[]; label: (v: T) => ReactNode; sub?: (v: T) => ReactNode; onPick: (v: T) => void; onClose: () => void; find: (v: T) => string }) {
  const [q, set] = useState(""), l = useMemo(() => { const s = fold(q); return s ? list.filter((v) => fold(find(v)).includes(s)) : list; }, [q, list]); // eslint-disable-line
  return <Dialog title={title} onClose={onClose}>{list.length > 8 && <SearchBox value={q} onChange={set} />}<ul className="list" style={{ margin: "0 -18px" }}>{l.slice(0, 200).map((v) => <li key={v.id}><button type="button" className="item" onClick={() => onPick(v)}><span className="grow"><b>{label(v)}</b>{sub && <span className="muted small">{sub(v)}</span>}</span></button></li>)}</ul>{!l.length && <p className="muted">{t("মিল নেই।", "No match.")}</p>}</Dialog>;
}
import { toLatin } from "@k/core";
export const fold = (s: string) => toLatin(s).toLowerCase().trim();
export const SearchBox = ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) => <div style={{ position: "relative" }}><Search size={19} style={{ position: "absolute", left: 12, top: 15, color: "var(--ink-2)" }} aria-hidden /><Input type="search" style={{ paddingLeft: 40 }} value={value} aria-label={t("খুঁজুন", "Search")} placeholder={placeholder ?? t("নাম বা কোড", "Name or code")} onChange={(e) => onChange(e.target.value)} /></div>;
/** ছবি বড় হলে ফোনেই ছোট করে, 3G-তে যাতে দ্রুত যায় */
export async function shrink(file: File, max = 1000): Promise<string> { const b = await createImageBitmap(file), k = Math.min(1, max / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext("2d")!.drawImage(b, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.82); }
export const readFile = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(f); });
export function FileButton({ accept, onFile, children, capture, kind = "line" }: { accept: string; onFile: (f: File) => void; children: ReactNode; capture?: boolean; kind?: "line" }) { const r = useRef<HTMLInputElement>(null); return <><Button kind={kind} onClick={() => r.current?.click()}>{children}</Button><input ref={r} hidden type="file" accept={accept} capture={capture ? "environment" : undefined} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} /></>; }
export const useGo = () => { const r = useRouter(); return (p: string) => r.push(p); };
/** গোপন ছবি: token header লাগে বলে blob হিসেবে আসে */
export function Photo({ id, size = 56, name }: { id: string | null | undefined; size?: number; name: string }) {
  const [url, set] = useState<string | null>(null);
  useEffect(() => { let u: string | null = null, gone = false; set(null); if (id) void import("./api").then(async ({ raw }) => { const b = await (await raw("GET", `/api/files/${id}`)).blob(); if (!gone) { u = URL.createObjectURL(b); set(u); } }).catch(() => undefined); return () => { gone = true; if (u) URL.revokeObjectURL(u); }; }, [id]);
  return url ? <img src={url} alt={name} width={size} height={size} style={{ objectFit: "cover", border: "1px solid var(--line-2)" }} /> : <span aria-hidden style={{ width: size, height: size, display: "grid", placeItems: "center", background: "#e6e9eb", fontWeight: 700, flex: "none", fontSize: size / 2.6 }}>{name.trim()[0]}</span>;
}
import { n as num } from "@k/ui";
export function ago(d: string | Date): string { const h = Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 3_600_000)); return h < 1 ? t("এক ঘণ্টার কম", "under an hour") : h < 24 ? t(`${num(h)} ঘণ্টা`, `${h} hours`) : t(`${num(Math.floor(h / 24))} দিন`, `${Math.floor(h / 24)} days`); }
