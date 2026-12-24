"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Fingerprint } from "lucide-react";
import { Button, t } from "@k/ui";
import { isApp, Native, secure } from "./native";
/** ফিঙ্গারপ্রিন্ট লক: অ্যাপে, মালিক বা কর্মচারী নিজে চালু করলে। পেছনে ৬০ সেকেন্ড গেলে আবার চায়। */
export const lockOn = async () => isApp() && (await secure.get("lock")) === "1";
export function LockGate({ children }: { children: ReactNode }) {
  const [shut, set] = useState(false);
  const open = async () => { const r = await Native.lock.verify!({ reason: t("হিসাব খুলতে আঙুলের ছাপ দিন", "Use your fingerprint to open") }).catch(() => ({ ok: false })); if (r.ok) set(false); };
  useEffect(() => {
    if (!isApp()) return;
    let away = 0, h: any;
    void lockOn().then((on) => { if (on) { set(true); void open(); } });
    void Native.app.addListener!("appStateChange", async (s: { isActive: boolean }) => { if (!s.isActive) away = Date.now(); else if (away && Date.now() - away > 60_000 && (await lockOn())) { set(true); void open(); } }).then((x) => { h = x; });
    return () => { h?.remove?.(); };
  }, []);
  return shut ? <main className="center"><Fingerprint size={56} /><h1>{t("লক করা আছে", "Locked")}</h1><Button onClick={open}>{t("খুলুন", "Unlock")}</Button></main> : <>{children}</>;
}
