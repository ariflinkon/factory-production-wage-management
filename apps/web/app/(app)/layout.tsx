"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, ChevronLeft, ChevronRight, Languages, LogOut, Menu } from "lucide-react";
import { Button, Failed, getLang, Loading, n, t, useLang } from "@k/ui";
import { APP, DEMO, ApiError, call, get, offline, session, whenSignedOut } from "@/lib/api";
import { signOut } from "@/lib/signout";
import { applyBrand, chooseLang, Mark, src, useBrand } from "@/lib/boot";
import { MeCtx, useMe, forget, type Me } from "@/lib/hooks";
import { allowed, GROUPS, NAV } from "@/lib/nav";
import { outbox, useOutbox } from "@/lib/outbox";
import { store } from "@/lib/store";
import { ROLE, word } from "@/lib/words";
import { LockGate } from "@/lib/lock";
import { registerPush } from "@/lib/push";

export default function Shell({ children }: { children: ReactNode }) {
  const router = useRouter(), path = usePathname().replace(/\/$/, "") || "/";
  useLang();
  const [me, set] = useState<Me | null>(null), [err, setErr] = useState<ApiError | null>(null), [min, setMin] = useState(false);
  const load = useCallback(async () => {
    try { const m = await get<Me>("/api/me"); set(m); setErr(null); applyBrand(m.brand); void store().keep("me", m).catch((e) => console.error("keep", e?.message)); }
    catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (offline(e)) { const m = await store().kept<Me>("me"); if (m) return set(m); }
      if (e.status !== 401) setErr(e);
    }
  }, []);
  useEffect(() => {
    whenSignedOut(async (e) => {
      // মালিক ফোন বাতিল করলে ফোনের ডেটা মোছে; শুধু session শেষ হলে অপাঠানো এন্ট্রি থাকে
      if (e.data?.wipe) { await store().wipe(); await call("POST", "/api/auth/wiped").catch(() => undefined); await session.set({ token: null, device: null }); }
      else await session.set({ token: null });
      forget(); router.replace("/welcome");
    });
    setMin(localStorage.getItem("side") === "min"); void load();
  }, []);  
  // notification-এ চাপলে
  useEffect(() => { const f = (e: Event) => router.push((e as CustomEvent<string>).detail); window.addEventListener("go", f); return () => window.removeEventListener("go", f); }, []);  
  const id = me?.me.id;
  useEffect(() => { if (id && !me?.me.support) { void outbox.start(id); void registerPush(); } }, [id]);  
  useEffect(() => { if (me?.me.role === "owner" && me.factory.setupStep < 5 && !me.package.blocked && path === "/" && !sessionStorage.getItem("later")) router.replace("/setup"); }, [me, path]);  
  if (err) return <main className="center"><Failed offline={offline(err)} message={offline(err) ? undefined : err.message} retry={load} /></main>;
  if (!me) return <main className="center"><Loading /></main>;
  const fold = () => { setMin(!min); localStorage.setItem("side", min ? "wide" : "min"); };
  return <MeCtx value={{ me, reload: load }}><LockGate>{me.package.blocked && !["/package", "/data"].includes(path) ? <Blocked me={me} /> : <div className={`shell ${min ? "min" : ""}`}><Side me={me} path={path} min={min} fold={fold} /><Top me={me} /><div><Strips me={me} /><main className="main">{children}</main></div><Bottom me={me} path={path} /></div>}</LockGate></MeCtx>;
}
const Lang = () => <button type="button" className="icon-btn" aria-label={getLang() === "bn" ? "English" : "বাংলা"} title={getLang() === "bn" ? "English" : "বাংলা"} onClick={() => chooseLang(getLang() === "bn" ? "en" : "bn")}><Languages size={21} /></button>;
const Bells = ({ me }: { me: Me }) => <Link href="/notifications" className={`icon-btn ${me.unread ? "dot" : ""}`} data-n={n(me.unread)} aria-label={t("বার্তা", "Notifications")}><Bell size={21} /></Link>;
function Side({ me, path, min, fold }: { me: Me; path: string; min: boolean; fold: () => void }) {
  const b = useBrand();
  return <aside className="side"><button type="button" className="fold-btn" onClick={fold} aria-label={min ? t("মেনু বড় করুন", "Open the menu") : t("মেনু ছোট করুন", "Fold the menu")} aria-expanded={!min}>{min ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}</button>
    <Link href="/" className="brand">{b.icon ? <img src={src(b.icon)!} alt="" width={32} height={32} /> : !b.logoDark || min ? <Mark b={b} /> : null}<span className="lbl">{b.logoDark ? <img src={src(b.logoDark)!} alt={b.name} /> : getLang() === "bn" ? b.name : b.nameEn}</span></Link>
    <div className="in-side"><nav aria-label={t("মেনু", "Menu")}>{(Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map((g) => { const l = NAV.filter((i) => i.group === g && allowed(me, i)); return l.length ? <div key={g}><h3>{GROUPS[g]()}</h3>{l.map((i) => <Link key={i.href} href={i.href} title={min ? i.label() : undefined} aria-current={on(path, i.href) ? "page" : undefined}><i.icon size={21} /><span className="lbl">{i.label()}</span></Link>)}</div> : null; })}</nav></div>
    <div className="who"><div className="grow lbl"><b>{me.me.name}</b>{word(ROLE, me.me.role)}</div><Bells me={me} /><Lang /><button type="button" className="icon-btn" onClick={signOut} aria-label={t("বের হন", "Sign out")}><LogOut size={20} /></button></div></aside>;
}
const on = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
const Top = ({ me }: { me: Me }) => <header className="top"><Link href="/" className="grow"><b>{me.factory.name}</b></Link><Lang /><Bells me={me} /></header>;
function Bottom({ me, path }: { me: Me; path: string }) {
  const first = NAV.filter((i) => ["/", "/attendance", "/work", "/wages", "/materials", "/advances"].includes(i.href) && allowed(me, i)).slice(0, 4), rest = !first.some((i) => on(path, i.href));
  return <nav className="bottom" aria-label={t("নিচের মেনু", "Bottom menu")}>{first.map((i) => <Link key={i.href} href={i.href} aria-current={on(path, i.href) ? "page" : undefined}><i.icon size={23} />{i.label()}</Link>)}<Link href="/more" aria-current={rest ? "page" : undefined}><Menu size={23} />{t("আরও", "More")}</Link></nav>;
}
function Strips({ me }: { me: Me }) {
  const o = useOutbox(), p = me.package;
  return <>
    {!o.online && <div className="strip" role="status">{t("নেট নেই। হাজিরা ও কাজ ফোনে জমা থাকবে, নেট এলে নিজে যাবে।", "Offline. Attendance and work are kept here and sent later.")}</div>}
    {o.waiting > 0 && <div className="strip"><span className="grow">{t(`${n(o.waiting)}টি এন্ট্রি পাঠানো বাকি`, `${o.waiting} entries not sent yet`)}{o.stopped ? `: ${o.stopped}` : ""}</span><Link href="/work/outbox">{t("দেখুন", "See")}</Link><Button kind="line" busy={o.busy} onClick={() => outbox.flush()}>{t("এখন পাঠান", "Send now")}</Button></div>}
    {me.me.support && <div className="strip bad">{t("সাপোর্ট হিসেবে শুধু দেখছেন। কিছু বদলানো যাবে না।", "Support view. Nothing can be changed.")}</div>}
    {me.factory.isDemo && <div className="strip demo-bar"><span className="grow">{t("এটি ডেমো কারখানা। তথ্যগুলো নমুনা।", "This is the demo factory with sample data.")}</span>{DEMO && <a href={process.env.NEXT_PUBLIC_BUY_URL ?? "https://geckox.net/factory-production-wages#pricing"}>{t("নিজের কারখানার জন্য নিন", "Get it for your factory")}</a>}</div>}
    {p.state === "readonly" ? <div className="strip bad"><span className="grow">{t("প্যাকেজের মেয়াদ শেষ। পুরোনো হিসাব দেখা ও নামানো যাবে, নতুন লেখা বন্ধ।", "Your package has ended. You can view and export only.")}</span>{!APP && p.plansUrl && <Link href="/package">{t("নবায়ন", "Renew")}</Link>}</div> : p.state === "grace" ? <div className="strip bad"><span className="grow">{t("প্যাকেজের মেয়াদ শেষ হয়েছে। ৭ দিন পর নতুন লেখা বন্ধ হবে।", "Your package has ended. New entries stop after 7 days.")}</span>{!APP && p.plansUrl && <Link href="/package">{t("নবায়ন", "Renew")}</Link>}</div> : p.daysLeft <= 7 && me.me.role === "owner" && !APP ? <div className="strip"><span className="grow">{p.trial ? t(`ট্রায়াল আর ${n(p.daysLeft)} দিন।`, `${p.daysLeft} trial days left.`) : t(`প্যাকেজ আর ${n(p.daysLeft)} দিন।`, `${p.daysLeft} days left in your package.`)}</span><Link href="/package">{t("প্যাকেজ দেখুন", "See packages")}</Link></div> : null}
    {me.ask && <AskSupport me={me} />}
    {me.announcements?.map((a) => <div className="strip" key={a.id}><b>{a.title}</b> {a.body}</div>)}
  </>;
}
function AskSupport({ me }: { me: Me }) { const { reload } = useMe(), go = async (ok: boolean) => { await call("POST", "/api/support-access", { id: me.ask.id, ok }); await reload(); }; return <div className="strip"><span className="grow">{t(`সাপোর্ট ২৪ ঘণ্টার জন্য আপনার হিসাব দেখতে চায় (শুধু দেখা)। কারণ: ${me.ask.reason}`, `Support asks to view your data for 24 hours. Reason: ${me.ask.reason}`)}</span><Button onClick={() => go(true)}>{t("দেখতে দিন", "Allow")}</Button><Button kind="line" onClick={() => go(false)}>{t("না", "No")}</Button></div>; }
function Blocked({ me }: { me: Me }) {
  return <main className="center"><h1>{APP ? t("আপনার প্যাকেজে মোবাইল অ্যাপ নেই", "Your package does not include the mobile app") : t("আপনার প্যাকেজে ওয়েব নেই", "Your package does not include the web")}</h1>
    {APP ? <p>{t("কম্পিউটারের ব্রাউজারে আগের মতোই কাজ চলবে।", "You can keep working in the browser on a computer.")}</p> : <><p>{t("মোবাইল অ্যাপে আগের মতোই কাজ চলবে, সব হিসাব সেখানে আছে। ওয়েবেও কাজ করতে প্যাকেজ বাড়ান।", "The mobile app works as before. To work here too, upgrade your package.")}</p>{me.package.appUrl && <><a className="btn" href={me.package.appUrl}>{t("Android অ্যাপ নামান", "Download the Android app")}</a><p className="muted">{t(`ফোনের ব্রাউজারে লিখুন: ${me.package.appUrl.replace("https://", "")}`, `Or type this in the phone's browser: ${me.package.appUrl.replace("https://", "")}`)}</p></>}{me.me.role === "owner" && <><Link className="btn" href="/package">{t("প্যাকেজ বাড়ান", "Upgrade")}</Link><Link className="btn line" href="/data">{t("সব তথ্য নামান বা account মুছুন", "Export data or delete account")}</Link></>}</>}
    <Button kind="plain" onClick={signOut}>{t("বের হন", "Sign out")}</Button></main>;
}
