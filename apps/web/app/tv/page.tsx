"use client";
import { useEffect, useRef, useState } from "react";
import { Loading, n, Qty, qtyText, t } from "@k/ui";
import { ApiError, call, offline } from "@/lib/api";
import { ago } from "@/lib/page";
const KEY = "tv", time = (d: Date) => n(d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dhaka" }));
/** দেয়ালের TV: দূর থেকে পড়ার মতো বড় লেখা, নিজে নিজে হালনাগাদ। token # বা এই TV-র ভেতরে থাকে, URL-এর query-তে নয়। */
export default function Tv() {
  const [d, set] = useState<any>(null), [at, setAt] = useState<Date | null>(null), [now, setNow] = useState<Date | null>(null), [pair, setPair] = useState<{ code: string; secret: string } | null>(null), [note, setNote] = useState(""), token = useRef<string | null>(null);
  useEffect(() => {
    let stop = false, timer: ReturnType<typeof setTimeout>, p: { code: string; secret: string } | null = null, since = 0; const later = (f: () => void, ms: number) => { if (!stop) timer = setTimeout(f, ms); };
    const link = async () => {
      try {
        if (!p || Date.now() - since > 14 * 60_000) { p = await call("POST", "/api/public/tv/start", {}); since = Date.now(); setPair(p); setNote(""); }
        const r = await call("POST", "/api/public/tv/claim", p!); if (r.token) { token.current = r.token; localStorage.setItem(KEY, r.token); setPair(null); return void load(); }
      } catch (e) { if (offline(e)) setNote(t("ইন্টারনেট নেই। লাইন এলে নিজে চালু হবে।", "No internet. It will start by itself.")); else { p = null; } }
      later(link, 5000);
    };
    const load = async () => {
      try { set(await call("POST", "/api/public/tv", { token: token.current })); setAt(new Date()); setNote(""); }
      catch (e) { if (e instanceof ApiError && e.status === 404) { localStorage.removeItem(KEY); token.current = null; set(null); history.replaceState(null, "", "/tv"); return void link(); } setNote(t("ইন্টারনেট নেই, আগের হিসাব দেখানো হচ্ছে।", "No internet. Showing earlier figures.")); }
      later(load, 60_000);
    };
    token.current = location.hash.slice(1) || localStorage.getItem(KEY); void (token.current ? load() : link());
    const clock = setInterval(() => setNow(new Date()), 10_000); setNow(new Date()); void (navigator as any).wakeLock?.request("screen").catch(() => undefined);
    return () => { stop = true; clearTimeout(timer); clearInterval(clock); };
  }, []);
  if (pair) return <main className="tv mid"><h1>{t("এই TV চালু করতে", "To turn on this TV")}</h1><p>{t("মালিকের ফোন বা কম্পিউটারে \"ফ্লোরের TV\" খুলে এই কোড লিখুন", "Open \"Floor TV\" on the owner's phone or computer and type this code")}</p><div className="tv-code">{n(pair.code.slice(0, 3))} {n(pair.code.slice(3))}</div>{note && <p>{note}</p>}</main>;
  if (!d) return <main className="tv mid">{note ? <p>{note}</p> : <Loading />}</main>;
  const target = d.steps.reduce((s: number, v: any) => s + v.targetM, 0);
  return <main className="tv"><header><h1>{d.factory}<small>{[d.unit, d.label].filter(Boolean).join(", ")}</small></h1><b>{now && time(now)}</b></header>
    <section><h2>{t("আজকের কাজ", "Today's work")}</h2>{d.steps.length ? <ul>{d.steps.map((s: any) => { const p = s.targetM ? Math.min(100, (s.doneM / s.targetM) * 100) : 0; return <li key={s.name}><div><span>{s.name}</span><span><b><Qty v={s.doneM} /></b>{s.targetM > 0 && <small> / {qtyText(s.targetM)}</small>}</span></div>{s.targetM > 0 && <i className={p >= 100 ? "full" : ""}><u style={{ width: `${p}%` }} /></i>}</li>; })}</ul> : <p>{t("আজ এখনো কাজ লেখা হয়নি।", "No work recorded yet today.")}</p>}{d.steps.length > 0 && !target && <p>{t("আজকের টার্গেট এখনো দেওয়া হয়নি।", "No target set for today yet.")}</p>}</section>
    <section><h2>{t("আটকে আছে", "Stuck")}</h2>{d.stuck.length ? <ul>{d.stuck.map((l: any) => <li key={l.code}><div><span>{l.step}<small>{n(l.code)} {l.product}{l.size && `, ${n(l.size)}`}</small></span><span><b>{ago(l.since)}</b><small>{l.waitingM > 0 && `${qtyText(l.waitingM)} ${t("বাকি", "left")}`}</small></span></div>{l.paused && <small className="why">{l.paused}</small>}</li>)}</ul> : <p className="ok">{t("কোথাও আটকে নেই।", "Nothing is stuck.")}</p>}</section>
    <footer>{note || (at && t(`${time(at)} পর্যন্ত`, `As of ${time(at)}`))}</footer></main>;
}
