"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogIn, QrCode } from "lucide-react";
import { Button, Keypad, Note, t } from "@k/ui";
import { APP, ApiError, ASKS_SERVER, BASE, call, fail, forgetServer, get, session } from "@/lib/api";
import { Wordmark } from "@/lib/boot";
import { isApp, Native, secure } from "@/lib/native";
import { ROLE, word } from "@/lib/words";
interface People { factory: string; people: { id: string; name: string; role: string }[] }
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** মালিক: system browser-এ GeckoX login, তারপর অ্যাপে ফেরা (PKCE)। WebView-এর ভেতরে কোনো login নয়। */
async function ownerSignIn() {
  if (!APP) { location.href = "/login"; return; }
  const verifier = b64(crypto.getRandomValues(new Uint8Array(48))), challenge = b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  await secure.set("verifier", verifier);
  const url = `${BASE}/login?client=app&challenge=${challenge}`;
  if (isApp()) await Native.browser.open!({ url }); else location.href = url;
}
/** karkhana://auth?code=…; new URL() নয়, কারণ ১৩০-এর আগের WebView নিজস্ব scheme-এর host পড়ে না, তখন login চুপচাপ আটকে যেত */
function returned(url: string) { const m = /^karkhana:\/\/([a-z]+)\/?(\?[^#]*)?(#.*)?$/.exec(url); return m && { to: m[1], code: new URLSearchParams(m[2] ?? "").get("code"), hash: m[3] ?? "" }; }
async function finishOwner(code: string) {
  const verifier = await secure.get("verifier"); if (!verifier) return;
  const r = await call("POST", "/api/auth/app/exchange", { code, verifier, device: navigator.userAgent.match(/;\s([^;)]+)\sBuild/)?.[1] ?? "ফোন" });
  await secure.remove("verifier"); await session.set({ token: r.token, device: r.device });
}
export default function Welcome() {
  const router = useRouter(), [p, set] = useState<People | null>(null), [who, setWho] = useState<string | null>(null), [pin, setPin] = useState(""), [msg, setMsg] = useState<string | null>(null), [busy, setBusy] = useState(false), [again, setAgain] = useState(false);
  useEffect(() => {
    setAgain(new URLSearchParams(location.search).has("again"));
    get<People>("/api/auth/people").then((d) => { set(d); if (d.people.length === 1) setWho(d.people[0]!.id); }).catch(() => undefined);
    if (!isApp()) return;
    let h: any; void Native.app.addListener!("appUrlOpen", (e: { url: string }) => { const u = returned(e.url); if (u?.to === "auth" && u.code) void finishOwner(u.code).then(() => { void Native.browser.close!().catch(() => undefined); router.replace("/"); }).catch(fail); if (u?.to === "join") router.push("/join" + u.hash); }).then((x) => { h = x; });
    return () => { h?.remove?.(); };
  }, []);  
  const key = async (k: string) => {
    if (busy) return; const next = (k === "<" ? pin.slice(0, -1) : pin + k).slice(0, 6); setPin(next); setMsg(null);
    if (next.length < 6) return;
    setBusy(true);
    try { const r = await call("POST", "/api/auth/pin", { memberId: who, pin: next }); if (APP) await session.set({ token: r.token }); router.replace("/"); }
    catch (e) { setPin(""); setMsg(e instanceof ApiError ? e.message + (e.data?.left ? t(` আর ${e.data.left.toLocaleString("bn")} বার চেষ্টা করা যাবে।`, ` ${e.data.left} tries left.`) : "") : t("আবার চেষ্টা করুন।", "Try again.")); }
    finally { setBusy(false); }
  };
  return <main className="center"><Wordmark />
    {again && <Note tone="wait">{t("ঢোকার সময় শেষ হয়ে গিয়েছিল। আবার চেষ্টা করুন।", "Sign-in took too long. Try again.")}</Note>}
    {p?.people.length ? <>
      <div><h1>{p.factory}</h1><p className="muted">{who ? t("৬ সংখ্যার PIN দিন", "Enter your 6-digit PIN") : t("আপনি কে?", "Who are you?")}</p></div>
      {!who ? <div className="stack" style={{ gap: 8 }}>{p.people.map((m) => <button key={m.id} type="button" className="choice" onClick={() => setWho(m.id)}><span className="grow"><b>{m.name}</b><small>{word(ROLE, m.role)}</small></span></button>)}</div>
        : <>{p.people.length > 1 && <Button kind="line" onClick={() => { setWho(null); setPin(""); }}>{p.people.find((m) => m.id === who)?.name}: {t("অন্য কেউ?", "Someone else?")}</Button>}<div className="pin" aria-label="PIN" role="status">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} className={pin.length > i ? "on" : ""} />)}</div>{msg && <Note tone="bad">{msg}</Note>}<Keypad onKey={(k) => (k === "00" ? undefined : key(k))} /></>}
      <Button kind="plain" onClick={ownerSignIn}>{t("আমি মালিক, GeckoX account দিয়ে ঢুকব", "I am the owner, use my GeckoX account")}</Button>
    </> : <>
      <div><h1>{t("কে কত কাজ করল, কত মজুরি পাবে", "Who did how much, and what they earn")}</h1><p className="muted">{t("হাজিরা, কাজ, অগ্রিম ও মজুরি এক জায়গায়।", "Attendance, work, advances and wages in one place.")}</p></div>
      <Button wide icon={<LogIn size={20} />} onClick={ownerSignIn}>{t("মালিক: GeckoX account দিয়ে ঢুকুন", "Owner: sign in with GeckoX")}</Button>
      <Link className="btn line wide" href="/join"><QrCode size={20} />{t("কর্মচারী: মালিকের QR স্ক্যান করুন", "Staff: scan the owner's QR")}</Link>
      {ASKS_SERVER && <Button kind="plain" onClick={forgetServer}>{t("সার্ভারের ঠিকানা বদলান", "Change the server address")}</Button>}
      {!APP && <Link className="btn plain" href="/about">{t("এটি কী, দাম কত, ডেমো দেখুন", "What this is, prices and demo")}</Link>}
      <p className="small muted">{t("মালিকের কাছ থেকে ৬ সংখ্যার PIN-ও নিন। PIN শুধু এই যুক্ত করা ফোনে চলে।", "Ask the owner for your 6-digit PIN too. It works only on a linked phone.")} <Link href="/privacy">{t("গোপনীয়তা", "Privacy")}</Link></p>
    </>}</main>;
}
