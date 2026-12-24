"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Fingerprint } from "lucide-react";
import { Button, t } from "@k/ui";
import { isApp, Native, secure } from "./native";
import { signOut } from "./signout";
/** ফিঙ্গারপ্রিন্ট লক: অ্যাপে, মালিক বা কর্মচারী নিজে চালু করলে। পেছনে ৬০ সেকেন্ড গেলে আবার চায়। */
export const lockOn = async () => isApp() && (await secure.get("lock")) === "1";
export function LockGate({ children }: { children: ReactNode }) {
  const [shut, set] = useState<boolean | null>(isApp() ? null : false), [none, setNone] = useState(false);
  const open = async () => { const r = await Native.lock.verify!({ reason: t("হিসাব খুলতে আঙুলের ছাপ দিন", "Use your fingerprint to open") }).catch(() => ({ ok: false, why: "" })); setNone(r.why === "none"); if (r.ok) set(false); };
  useEffect(() => {
    if (!isApp()) return;
    let away = 0, h: any;
    void lockOn().then((on) => { set(on); if (on) void open(); });
    void Native.app.addListener!("appStateChange", async (s: { isActive: boolean }) => { if (!s.isActive) away = Date.now(); else if (away && Date.now() - away > 60_000 && (await lockOn())) { set(true); void open(); } }).then((x) => { h = x; });
    return () => { h?.remove?.(); };
  }, []);
  if (shut === null) return null;
  return shut ? <main className="center"><Fingerprint size={56} /><h1>{t("লক করা আছে", "Locked")}</h1><Button onClick={open}>{t("খুলুন", "Unlock")}</Button>{none && <><p className="muted">{t("ফোনের নিজের স্ক্রিন লক বন্ধ আছে। ফোনের সেটিংসে লক চালু করুন, অথবা বের হয়ে আবার ঢুকুন।", "The phone has no screen lock. Turn it on in phone settings, or sign out and in again.")}</p><Button kind="plain" onClick={() => secure.remove("lock").then(signOut)}>{t("বের হন", "Sign out")}</Button></>}</main> : <>{children}</>;
}
