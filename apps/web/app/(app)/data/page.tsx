"use client";
import { useState } from "react";
import { Button, day, Field, Input, Note, t } from "@k/ui";
import { call, openFile, session } from "@/lib/api";
import { useBusy, useMe } from "@/lib/hooks";
import { Page } from "@/lib/page";
import { store } from "@/lib/store";
export default function Data() {
  const { me } = useMe(), [name, set] = useState(""), [gone, setGone] = useState<string | null>(null), { busy, run } = useBusy();
  if (gone) return <Page title={t("account মোছার অনুরোধ নেওয়া হয়েছে", "Your account will be deleted")}><Note tone="done">{t(`${day(gone)} তারিখে সব তথ্য চিরতরে মুছে যাবে। তার আগে মত বদলালে সাপোর্টে জানান।`, `Everything is erased on ${day(gone)}. Contact support before then to undo this.`)}</Note></Page>;
  return <Page title={t("তথ্য নামানো ও account মোছা", "Export data or delete account")}><section className="sheet stack"><h2>{t("সব তথ্য এক Excel ফাইলে", "Everything in one Excel file")}</h2><p>{t("শ্রমিক, হাজিরা, কাজ, মজুরি, অগ্রিমসহ সব। ফাইলে NID ও মোবাইলও থাকবে, তাই সাবধানে রাখুন।", "Workers, attendance, work, wages, advances and more. It includes NID and mobile numbers, so keep it safe.")}</p><Button busy={busy === "e"} onClick={() => run("e", () => openFile("/api/export/all", "factory-data.xlsx"))}>{t("সব তথ্য নামান", "Download everything")}</Button></section>
    {!me.factory.isDemo && <section className="sheet stack"><h2>{t("account মুছুন", "Delete the account")}</h2><p>{t("সবাই সঙ্গে সঙ্গে বের হয়ে যাবে, শ্রমিকের লিংক বন্ধ হবে, আর ৩০ দিন পর সব তথ্য চিরতরে মুছে যাবে। আগে তথ্য নামিয়ে নিন।", "Everyone is signed out at once, worker links stop, and all data is erased after 30 days. Export first.")}</p><Field label={t(`নিশ্চিত করতে কারখানার নাম লিখুন: ${me.factory.name}`, `Type the factory name to confirm: ${me.factory.name}`)}><Input value={name} onChange={(e) => set(e.target.value)} /></Field><Button kind="danger" busy={busy === "d"} disabled={name.trim() !== me.factory.name.trim()} onClick={() => run("d", async () => { const r = await call("POST", "/api/account/delete", { name }); await store().wipe().catch(() => undefined); await session.set({ token: null, device: null }); setGone(r.purgeAt); })}>{t("account মুছুন", "Delete account")}</Button></section>}</Page>;
}
