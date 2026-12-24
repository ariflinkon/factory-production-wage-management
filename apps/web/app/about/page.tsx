"use client";
import { useEffect, useState } from "react";
import { getLang, Languages as _L } from "./parts";
import { Button, Dialog, Pick, t } from "@k/ui";
import { call, fail, get } from "@/lib/api";
import { chooseLang, Wordmark } from "@/lib/boot";
import { Plans } from "@/lib/plans";
import { ROLE, word } from "@/lib/words";
const visit = (kind: string) => void call("POST", "/api/visit", { kind }).catch(() => undefined);
/** পণ্যের পাবলিক পাতা। Meta Pixel শুধু এখানেই বসে, অ্যাপের ভেতরে নয়। */
export default function About() {
  const [p, set] = useState<any>(null), [demo, setDemo] = useState<any[]>([]), [open, setOpen] = useState(false), [kind, setKind] = useState(""), [role, setRole] = useState("owner"), [busy, setBusy] = useState(false), bn = getLang() === "bn";
  useEffect(() => {
    visit("view"); void get("/api/plans").then((d) => { set(d); if (d.pixel && !(window as any).fbq) { const w = window as any, f: any = (w.fbq = (...a: any[]) => (f.callMethod ? f.callMethod(...a) : f.queue.push(a))); f.queue = []; f.version = "2.0"; f.loaded = true; w._fbq = f; const s = document.createElement("script"); s.async = true; s.src = "https://connect.facebook.net/en_US/fbevents.js"; document.head.append(s); f("init", d.pixel); f("track", "PageView"); } }).catch(() => undefined);
    void get("/api/demo").then((d) => { setDemo(d.kinds); setKind(d.kinds[0]?.kind ?? ""); if (location.hash === "#demo" && d.kinds.length) setOpen(true); }).catch(() => undefined);
  }, []);
  const enter = async () => { setBusy(true); try { await call("POST", "/api/demo", { kind, role }); visit("demo"); location.href = "/"; } catch (e) { fail(e); setBusy(false); } };
  const Q: [string, string, string, string][] = [
    ["work", t("কে কত কাজ করল?", "Who did how much?"), t("সুপারভাইজার ফোনে শ্রমিক বেছে পিস লেখে। শেষ কাজটি নিজে বসে থাকে, তাই কয়েক চাপেই শেষ। নেট না থাকলে ফোনে জমা থাকে।", "The supervisor picks a worker and types the pieces. The last job is filled in. It works offline too."), t("কাজ জমার পাতা", "Work entry screen")],
    ["wage", t("কে কত মজুরি পাবে?", "What does each person earn?"), t("পিস, দৈনিক, মাসিক বা দলের কাজ, সব মিলে এক চাপে হিসাব। প্রতিটি অঙ্কে চাপলে 'কীভাবে এলো' দেখা যায়।", "Piece, daily, monthly or team work, worked out in one tap. Tap any figure to see how it was reached."), t("মজুরির পাতা", "Wages screen")],
    ["board", t("কোন কাজ কোথায় আটকে আছে?", "Where is work stuck?"), t("বোর্ডে প্রতিটি লট কোন ধাপে, কত পিস বাকি আর কতক্ষণ ধরে থেমে আছে তা দেখা যায়। থামলে কারণও লেখা থাকে।", "The board shows which step every lot is at, how many pieces are left and how long it has waited, with the reason."), t("উৎপাদন বোর্ড", "Production board")],
    ["cost", t("একটা পিস বানাতে আসলে কত খরচ?", "What does one piece really cost?"), t("মাল, মজুরি, বাইরের কাজ আর ভাড়া-বিদ্যুতের ভাগ যোগ করে প্রতিটি লটের পিসপ্রতি খরচ বের হয়। পরিকল্পনার সঙ্গে কোথায় বেশি গেল তাও দেখা যায়।", "Material, wages, outside work and a share of rent and power give the cost per piece of every lot, next to the plan."), t("পিসের খরচ", "Cost per piece")],
  ];
  const F: [string, string][] = [
    [t("কম্পিউটার না থাকলে চলবে?", "Do I need a computer?"), t("চলবে। শুধু মোবাইল প্যাকেজেই সেটআপ থেকে মজুরি ও স্লিপ, সব আছে।", "No. The mobile package covers everything from setup to wage slips.")],
    [t("নেট না থাকলে?", "What if there is no internet?"), t("মোবাইল অ্যাপে পুরো দিন হাজিরা ও কাজ লেখা যায়, নেট এলে নিজে চলে যায়। মজুরি হিসাব ও অনুমোদনে নেট লাগে।", "The mobile app records attendance and work all day offline and sends it later. Wages and approvals need a connection.")],
    [t("পুরোনো খাতার হিসাব তোলা যাবে?", "Can I bring my old book?"), t("Excel থেকে শ্রমিক, পুরোনো অগ্রিম ও বকেয়া একবারে তোলা যায়। বিজয়ে লেখা ফাইলও চলে।", "Import workers, old advances and dues from Excel, including files typed in Bijoy.")],
    [t("সুপারভাইজার কি টাকার হিসাব দেখবে?", "Will supervisors see money?"), t("না। সে শুধু নিজের দলের হাজিরা ও কাজ দেখে।", "No. They see only their own team's attendance and work.")],
    [t("মেয়াদ শেষ হলে তথ্যের কী হবে?", "What happens when my package ends?"), t("৭ দিন আগের মতোই চলে। তারপর নতুন লেখা বন্ধ, কিন্তু পুরোনো হিসাব দেখা ও Excel-এ নামানো যায়।", "It works normally for 7 days. After that you can still view and export everything.")],
    [t("সফটওয়্যার কি নিজে বিকাশে টাকা পাঠায়?", "Does it send bKash payments?"), t("না। নম্বর যাচাই করে পাঠানোর তালিকা বানায়, পাঠানোর কাজ আপনি করেন।", "No. It checks numbers and prepares the payment list; you send the money.")],
  ];
  const start = <a className="btn" href="/login" onClick={() => visit("buy")}>{t("ফ্রি ট্রায়াল শুরু করুন", "Start the free trial")}</a>, tryIt = demo.length > 0 && <Button kind="line" onClick={() => setOpen(true)}>{t("ডেমো কারখানা চালিয়ে দেখুন", "Try the demo factory")}</Button>;
  return <div className="pub"><header><Wordmark /><span className="grow" /><_L onClick={() => chooseLang(bn ? "en" : "bn")} /><a className="btn line" href="/login">{t("ঢুকুন", "Sign in")}</a></header>
    <section className="hero"><div className="stack"><h1>{t("খাতার হিসাব, এবার ফোনে ও কম্পিউটারে", "Your factory's book, on phone and computer")}</h1><p>{t("৫ থেকে ১৫০ শ্রমিকের কারখানার হাজিরা, পিসের কাজ, অগ্রিম ও মজুরি। হিসাবে গরমিল নেই, প্রতিটি টাকার পেছনের কারণ দেখা যায়।", "Attendance, piece work, advances and wages for factories of 5 to 150 workers, with the reason behind every taka.")}</p><div className="row">{start}{tryIt}</div></div><img src="/about/book.jpg" alt={t("হাজিরা খাতার পাতা", "The attendance register")} width={1200} height={760} /></section>
    {Q.map(([img, h, b, alt]) => <section key={img} className="ans"><div><h2>{h}</h2><p>{b}</p></div><img src={`/about/${img}.jpg`} alt={alt} loading="lazy" width={1200} height={760} /></section>)}
    <section className="wide" id="price"><h2>{t("কোথায় কাজ করবেন, সেভাবে দাম", "Pay for where you work")}</h2><p>{t("ট্রায়ালে মোবাইল ও ক্লাউড দুটোই খোলা থাকে।", "The trial includes both mobile and cloud.")}</p>{p && <Plans rows={p.rows} pick={() => { visit("buy"); location.href = "/login"; }} />}</section>
    <section className="wide"><h2>{t("প্রশ্ন ও উত্তর", "Questions")}</h2>{F.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>
    <footer><div className="row">{start}{tryIt}{p?.support?.whatsapp && <a className="btn line" target="_blank" rel="noopener" href={`https://wa.me/88${p.support.whatsapp}`}>{t("WhatsApp-এ জিজ্ঞেস করুন", "Ask on WhatsApp")}</a>}</div><a href="/privacy">{t("গোপনীয়তা", "Privacy")}</a></footer>
    {open && <Dialog title={t("ডেমো কারখানা", "Demo factory")} onClose={() => setOpen(false)}><Pick label={t("কোন কারখানা", "Which factory")} options={demo.map((d) => [d.kind, d.name] as const)} value={kind} onChange={setKind} /><Pick label={t("কে হিসেবে দেখবেন", "Look around as")} options={Object.keys(ROLE).map((r) => [r, word(ROLE, r)] as const)} value={role} onChange={setRole} /><p className="muted">{t("সব তথ্য নমুনা। যা লিখবেন তা অন্য দর্শকও দেখতে পারে, আর প্রতি রাতে মুছে যায়। আসল কারও নাম বা নম্বর লিখবেন না।", "All data is made up. Others may see what you type and it is reset every night, so do not enter real names or numbers.")}</p><Button busy={busy} onClick={enter}>{t("ডেমোতে ঢুকুন", "Enter the demo")}</Button></Dialog>}</div>;
}
