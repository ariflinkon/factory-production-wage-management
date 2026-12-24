"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Overlay, setLang, useLang, type Lang } from "@k/ui";
import { get, session } from "./api";
import type { Brand } from "./hooks";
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
export const src = (p: string | null) => (p ? (process.env.NEXT_PUBLIC_API_URL ?? "") + p : null);
export function useBrand() { const [, set] = useState(0); useEffect(() => { const f = () => set((v) => v + 1); heard.add(f); return () => { heard.delete(f); }; }, []); return brand; }
export const Mark = ({ b }: { b: Brand }) => <span className="mark" aria-hidden>{b.name.trim()[0]}</span>;
export function Wordmark() { const b = useBrand(), l = useLang(); return <span className="wordmark">{b.logoLight ? <img src={src(b.logoLight)!} alt={b.name} /> : <><Mark b={b} />{l === "bn" ? b.name : b.nameEn}</>}</span>; }
export function chooseLang(l: Lang) { setLang(l); document.documentElement.lang = l; localStorage.setItem("lang", l); }
export function Boot({ children }: { children: ReactNode }) {
  const [ready, set] = useState(false);
  useEffect(() => { void (async () => {
    try { const b = localStorage.getItem("brand"); if (b) applyBrand(JSON.parse(b)); if (localStorage.getItem("lang") === "en") chooseLang("en"); } catch { /* */ }
    await session.load().catch(() => undefined); set(true);
    get<Brand>("/api/brand").then(applyBrand).catch(() => undefined);
  })(); }, []);
  useLang();
  return <>{ready ? children : <div style={{ minHeight: "100dvh" }} />}<Overlay /></>;
}
