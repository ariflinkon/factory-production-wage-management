"use client";
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { AlertTriangle, Check, CheckCircle2, CircleDot, Clock, CloudOff, Delete, Info, X, XCircle } from "lucide-react";
import { bn, formatQty, formatRate, formatTaka, parseDecimal } from "@k/core";

/** ---------- ভাষা: বাংলা ডিফল্ট ---------- */
export type Lang = "bn" | "en";
let lang: Lang = "bn"; const heard = new Set<() => void>();
export const setLang = (l: Lang) => { if (l === lang) return; lang = l; heard.forEach((f) => f()); };
export const getLang = () => lang;
export function useLang() { const [, set] = useState(0); useEffect(() => { const f = () => set((n) => n + 1); heard.add(f); return () => { heard.delete(f); }; }, []); return lang; }
export const t = (b: string, e: string) => (lang === "bn" ? b : e);
export const n = (v: number | string) => (lang === "bn" ? bn(v) : String(v));

/** ---------- সংখ্যা: প্রতি অঙ্ক সমান চওড়া ঘরে, যাতে ডানে সারি মেলে ---------- */
export function Digits({ children, className = "" }: { children: string; className?: string }) {
  return <span className={`num ${className}`} aria-label={children}>{[...children].map((c, i) => (/[০-৯]/.test(c) ? <span key={i} aria-hidden className="d">{c}</span> : /\d/.test(c) ? <span key={i} aria-hidden className="d la">{c}</span> : <span key={i} aria-hidden>{c}</span>))}</span>;
}
export const taka = (p: number | null | undefined) => formatTaka(Number(p ?? 0), lang === "en");
export const qtyText = (q: number | null | undefined) => formatQty(Number(q ?? 0), lang === "en");
export const Taka = ({ v, className }: { v: number | null | undefined; className?: string }) => <Digits className={`${className ?? ""}${Number(v) < 0 ? " neg" : ""}`}>{taka(v)}</Digits>;
export const Qty = ({ v, className }: { v: number | null | undefined; className?: string }) => <Digits className={className}>{qtyText(v)}</Digits>;
export const Rate = ({ v }: { v: number | null | undefined }) => <Digits>{formatRate(Number(v ?? 0), lang === "en")}</Digits>;
export const day = (d: string | null | undefined) => (d ? n(d.slice(0, 10).split("-").reverse().join("/")) : "");

/** ---------- বাটন ও ঘর ---------- */
export function Button({ kind, wide, busy, icon, children, className = "", type = "button", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "line" | "danger" | "plain"; wide?: boolean; busy?: boolean; icon?: ReactNode }) {
  return <button type={type} className={`btn ${kind ?? ""} ${wide ? "wide" : ""} ${className}`} disabled={busy || p.disabled} aria-busy={busy} {...p}>{icon}{busy ? t("একটু অপেক্ষা…", "Please wait…") : children}</button>;
}
export function Field({ label, hint, error, children }: { label: ReactNode; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{error ? <span className="err" role="alert">{error}</span> : hint ? <small>{hint}</small> : null}</label>;
}
export const Input = ({ className = "", bad, ...p }: InputHTMLAttributes<HTMLInputElement> & { bad?: boolean }) => <input className={`in ${className}`} aria-invalid={bad || undefined} {...p} />;
export const Area = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className="in" {...p} />;
export const Select = ({ children, className = "", ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select className={`in ${className}`} {...p}>{children}</select>;
export const Checkbox = ({ label, checked, onChange, disabled }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) => <label className="check"><input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>;
/** ১২৩ বা 123 দুটোই চলে; মান scaled integer। ভুল লেখা হলে undefined নয়, লাল দাগ। */
export function NumberInput({ value, onChange, scale, className = "", neg, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { value: number | null | undefined; onChange: (v: number | null) => void; scale: 0 | 2 | 3 | 4; neg?: boolean }) {
  const show = (v: number | null | undefined) => (v === null || v === undefined ? "" : (scale === 0 ? n(v) : (scale === 2 ? formatTaka(v, lang === "en").replace("৳", "") : scale === 4 ? formatRate(v, lang === "en").replace("৳", "") : formatQty(v, lang === "en")).replace(/([.][^০0]*)[০0]+$/, "$1").replace(/[.]$/, "")));
  const [text, set] = useState(show(value)), last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; set(show(value)); } });
  const parsed = text.trim() ? parseDecimal(text, scale) : null, bad = !!text.trim() && (parsed === null || (!neg && parsed < 0));
  return <input {...p} className={`in n ${className}`} inputMode="decimal" autoComplete="off" aria-invalid={bad || undefined} value={text} onChange={(e) => { set(e.target.value); const v = e.target.value.trim() ? parseDecimal(e.target.value, scale) : null, ok = v !== null && (neg || v >= 0) ? v : null; last.current = ok; onChange(ok); }} onBlur={() => { if (!bad) set(show(value)); }} />;
}
export const Pick = <T extends string | number>({ options, value, onChange, label }: { options: readonly (readonly [T, ReactNode])[]; value: T | null | undefined; onChange: (v: T) => void; label?: string }) => <div className="pick" role="group" aria-label={label}>{options.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>;
export const Tabs = <T extends string>({ options, value, onChange }: { options: readonly (readonly [T, ReactNode])[]; value: T; onChange: (v: T) => void }) => <div className="tabs" role="tablist">{options.map(([v, l]) => <button key={v} role="tab" type="button" aria-selected={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>;
export function Keypad({ onKey, dot }: { onKey: (k: string) => void; dot?: boolean }) {
  return <div className="pad" aria-label={t("সংখ্যার কীপ্যাড", "Number pad")}>{["1", "2", "3", "4", "5", "6", "7", "8", "9", dot ? "." : "00", "0", "<"].map((k) => <button key={k} type="button" aria-label={k === "<" ? t("মুছুন", "Erase") : n(k)} onClick={() => onKey(k)}>{k === "<" ? <Delete size={26} style={{ verticalAlign: "middle" }} /> : n(k)}</button>)}</div>;
}
export const typeKey = (text: string, k: string) => (k === "<" ? text.slice(0, -1) : k === "." && text.includes(".") ? text : (text + k).replace(/^0+(?=\d)/, "").slice(0, 7));

/** ---------- অবস্থা: রঙের সঙ্গে সবসময় লেখা ও আইকন ---------- */
export type Tone = "run" | "done" | "bad" | "wait" | "none";
const ICON = { run: CircleDot, done: Check, bad: XCircle, wait: Clock, none: CircleDot };
export const Tag = ({ tone = "none", children }: { tone?: Tone; children: ReactNode }) => { const I = ICON[tone]; return <span className={`tag ${tone}`}><I size={14} aria-hidden />{children}</span>; };
export const Note = ({ tone = "run", children }: { tone?: "run" | "bad" | "wait" | "done"; children: ReactNode }) => { const I = tone === "bad" || tone === "wait" ? AlertTriangle : tone === "done" ? CheckCircle2 : Info; return <div className={`note ${tone === "run" ? "" : tone}`} role={tone === "bad" ? "alert" : undefined}><I size={20} aria-hidden /><div className="grow">{children}</div></div>; };
export const Loading = () => <div className="load" role="status" aria-label={t("লোড হচ্ছে", "Loading")}><i /><i /><i /></div>;
export const Empty = ({ icon, title, children, action }: { icon?: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode }) => <div className="empty">{icon}<h2>{title}</h2>{children && <p>{children}</p>}{action}</div>;
export const Failed = ({ offline, message, retry }: { offline?: boolean; message?: string; retry?: () => void }) => <div className="empty" role="alert">{offline ? <CloudOff size={40} /> : <AlertTriangle size={40} />}<h2>{offline ? t("নেট নেই", "You are offline") : t("দেখানো যাচ্ছে না", "This cannot be shown")}</h2><p>{message ?? (offline ? t("নেট এলে আবার চেষ্টা করুন। হাজিরা ও কাজ এখনো লেখা যাবে।", "Try again when you are online. Attendance and work can still be entered.") : t("একটু পর আবার চেষ্টা করুন।", "Try again shortly."))}</p>{retry && <Button kind="line" onClick={retry}>{t("আবার চেষ্টা", "Try again")}</Button>}</div>;

export function Dialog({ title, onClose, children, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null), id = useId(), close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null, el = box.current!;
    (el.querySelector<HTMLElement>("[autofocus], .body input:not([type=checkbox]), .body select, .body textarea") ?? el).focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); close.current(); }
      if (e.key === "Tab") { const f = [...el.querySelectorAll<HTMLElement>("a[href],button:not(:disabled),input:not(:disabled),select,textarea")]; if (!f.length) return; const a = document.activeElement; if (e.shiftKey && a === f[0]) { e.preventDefault(); f.at(-1)!.focus(); } else if (!e.shiftKey && a === f.at(-1)) { e.preventDefault(); f[0]!.focus(); } }
    };
    el.addEventListener("keydown", key); document.body.style.overflow = "hidden";
    return () => { el.removeEventListener("keydown", key); if (!document.querySelector(".veil .dlg:not([data-gone])") || document.querySelectorAll(".veil").length <= 1) document.body.style.overflow = ""; back?.focus?.({ preventScroll: true }); };
  }, []);
  return <div className="veil" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className={`dlg ${wide ? "wide" : ""}`} role="dialog" aria-modal aria-labelledby={id} ref={box} tabIndex={-1}><header><h2 id={id}>{title}</h2><button className="icon-btn" type="button" aria-label={t("বন্ধ করুন", "Close")} onClick={onClose}><X /></button></header><div className="body">{children}</div></div></div>;
}
/** ---------- ছোট বার্তা ও "নিশ্চিত?" ---------- */
interface Msg { id: number; text: string; bad?: boolean } let seq = 0; let msgs: Msg[] = []; let paint: (() => void) | null = null;
export function toast(text: string, bad = false) { const m = { id: ++seq, text, bad }; msgs = [...msgs.slice(-2), m]; paint?.(); setTimeout(() => { msgs = msgs.filter((x) => x !== m); paint?.(); }, bad ? 7000 : 3500); }
interface Ask { title: string; body: ReactNode; yes: string; danger?: boolean; done: (v: boolean) => void } let asked: Ask | null = null;
export const ask = (title: string, body: ReactNode, yes = t("হ্যাঁ, করুন", "Yes"), danger = false) => new Promise<boolean>((done) => { asked = { title, body, yes, danger, done }; paint?.(); });
export function Overlay() {
  const [, set] = useState(0); useEffect(() => { paint = () => set((v) => v + 1); return () => { paint = null; }; }, []);
  const end = (v: boolean) => { const a = asked; asked = null; a?.done(v); set((x) => x + 1); };
  return <>{asked && <Dialog title={asked.title} onClose={() => end(false)}><div>{asked.body}</div><footer><Button kind="line" onClick={() => end(false)}>{t("না, ফিরে যান", "No, go back")}</Button><Button kind={asked.danger ? "danger" : undefined} onClick={() => end(true)}>{asked.yes}</Button></footer></Dialog>}<div className="toasts" aria-live="polite">{msgs.map((m) => <div key={m.id} className={`toast ${m.bad ? "bad" : ""}`}>{m.bad ? <AlertTriangle size={20} /> : <CheckCircle2 size={20} />}<span className="grow">{m.text}</span></div>)}</div></>;
}
