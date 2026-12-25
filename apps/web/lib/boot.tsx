"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Button, Field, Input, Note, Overlay, setLang, t, useLang, type Lang } from "@k/ui";
import { BASE, DEMO, connectServer, get, loadServer, session } from "./api";
import type { Brand } from "./hooks";
import dynamic from "next/dynamic";
const Gate = DEMO ? dynamic(() => import("./demo").then((m) => m.DemoGate), { ssr: false }) : null;
let brand: Brand = { name: "উৎপাদন ও মজুরি", nameEn: "Production & Wages", color: "#C2480A", logoLight: null, logoDark: null, icon: null, favicon: null };
const heard = new Set<() => void>();
const mix = (h: string, k: number) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");
/** ব্র্যান্ড API থেকে, তাই deploy ছাড়াই ওয়েব ও অ্যাপে বদলায় */
export function applyBrand(b: Brand) {
  brand = b; const s = document.documentElement.style;
  s.setProperty("--accent", b.color); s.setProperty("--accent-dark", mix(b.color, 0.8));
  document.title = b.name;
  if (b.favicon) { let l = document.querySelector<HTMLLinkElement>("link[rel=icon]"); if (!l) { l = document.createElement("link"); l.rel = "icon"; document.head.append(l); } l.href = src(b.favicon)!; }
  try { localStorage.setItem("brand", JSON.stringify(b)); } catch { /* জায়গা নেই */ }
  heard.forEach((f) => f());
}
export const src = (p: string | null) => (p ? BASE + p : null);
export function useBrand() { const [, set] = useState(0); useEffect(() => { const f = () => set((v) => v + 1); heard.add(f); return () => { heard.delete(f); }; }, []); return brand; }
export const Mark = ({ b }: { b: Brand }) => <span className="mark" aria-hidden>{b.name.trim()[0]}</span>;
export function Wordmark() { const b = useBrand(), l = useLang(); return <span className="wordmark">{b.logoLight ? <img src={src(b.logoLight)!} alt={b.name} /> : <><Mark b={b} />{l === "bn" ? b.name : b.nameEn}</>}</span>; }
export function chooseLang(l: Lang) { setLang(l); document.documentElement.lang = l; localStorage.setItem("lang", l); }
function Server({ onDone }: { onDone: () => void }) {
  const [v, set] = useState(""), [busy, setBusy] = useState(false), [bad, setBad] = useState(false);
  const go = async () => { setBusy(true); setBad(false); try { await connectServer(v); onDone(); } catch { setBad(true); } finally { setBusy(false); } };
  return <main className="center"><Wordmark /><div><h1>{t("সার্ভারের ঠিকানা দিন", "Enter the server address")}</h1><p className="muted">{t("এটি পরীক্ষার অ্যাপ। যে ওয়েব ঠিকানায় সফটওয়্যারটি চলছে, সেটি লিখুন।", "This is a test app. Enter the web address where the software runs.")}</p></div>
    <Field label={t("ওয়েব ঠিকানা", "Web address")}><Input value={v} onChange={(e) => set(e.target.value)} inputMode="url" autoCapitalize="none" placeholder="app.example.com" /></Field>
    {bad && <Note tone="bad">{t("এই ঠিকানায় সফটওয়্যারটি পাওয়া যায়নি। বানান ও ইন্টারনেট দেখে আবার চেষ্টা করুন। ঠিকানায় https থাকতে হবে।", "The software was not found there. Check the spelling and your internet. The address must support https.")}</Note>}
    <Button wide busy={busy} disabled={!v.trim()} onClick={go}>{t("যুক্ত করুন", "Connect")}</Button></main>;
}
export function Boot({ children }: { children: ReactNode }) {
  const [ready, set] = useState(false), [ask, setAsk] = useState(false);
  useEffect(() => { void (async () => {
    try { const b = localStorage.getItem("brand"); if (b) applyBrand(JSON.parse(b)); if (localStorage.getItem("lang") === "en") chooseLang("en"); } catch { /* */ }
    await session.load().catch(() => undefined);
    if (!loadServer()) { setAsk(true); return; }
    set(true);
    if (!DEMO) get<Brand>("/api/brand").then(applyBrand).catch(() => undefined);
  })(); }, [ask]);
  useLang();
  return <>{ask ? <Server onDone={() => setAsk(false)} /> : ready ? (Gate ? <Gate top={<Wordmark />}>{children}</Gate> : children) : <div style={{ minHeight: "100dvh" }} />}<Overlay /></>;
}
