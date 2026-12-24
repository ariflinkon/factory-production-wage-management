"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Loading, t } from "@k/ui";
import { APP, call, fail, session } from "@/lib/api";
import { Wordmark } from "@/lib/boot";
import { Scanner } from "@/lib/scan";
import { store } from "@/lib/store";
export default function Join() {
  const router = useRouter(), [busy, set] = useState(false), [code, setCode] = useState("");
  const link = async (raw: string) => {
    const c = raw.includes("#") ? raw.split("#")[1]! : raw.trim(); if (busy || c.length < 10) return;
    set(true);
    try { const r = await call("POST", "/api/auth/join", { code: c, client: APP ? "app" : "web", name: navigator.userAgent.match(/;\s([^;)]+)\sBuild/)?.[1] ?? (APP ? "ফোন" : "ব্রাউজার") }); await store().wipe().catch(() => undefined); if (APP) await session.set({ device: r.device, token: null }); router.replace("/welcome"); }
    catch (e) { fail(e); set(false); }
  };
  useEffect(() => { const h = location.hash.slice(1); if (h) { history.replaceState(null, "", location.pathname); void link(h); } }, []); // eslint-disable-line
  return <main className="center"><Wordmark /><h1>{t("ফোন যুক্ত করুন", "Link this phone")}</h1>{busy ? <Loading /> : <><Scanner reason={t("মালিকের ফোনে বা কম্পিউটারে দেখানো QR পড়তে ক্যামেরা লাগে। ছবি কোথাও রাখা হয় না।", "The camera is used to read the owner's QR. No picture is kept.")} onCode={link} /><Field label={t("অথবা কোডটি লিখুন", "Or type the code")}><Input value={code} autoCapitalize="none" autoCorrect="off" onChange={(e) => setCode(e.target.value)} /></Field><Button onClick={() => link(code)} disabled={code.trim().length < 10}>{t("যুক্ত করুন", "Link")}</Button></>}</main>;
}
