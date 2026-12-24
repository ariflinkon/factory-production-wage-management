"use client";
import { useEffect, useState } from "react";
import { Button, Empty, getLang, t } from "@k/ui";
import { call, fail } from "@/lib/api";
import { chooseLang, Wordmark } from "@/lib/boot";
import { Show, useGet } from "@/lib/hooks";
import { Languages } from "../w/ui";
import { Factories, Log, Report } from "./factories";
import { Health } from "./health";
import { BrandForm, Coupons, Prices, Switches } from "./money";
import { Announcements, LawPage, Templates } from "./rules";
const PAGES = () => ({ report: [t("রিপোর্ট", "Report"), Report], factories: [t("কারখানা", "Factories"), Factories], prices: [t("দাম", "Prices"), Prices], coupons: [t("কুপন", "Coupons"), Coupons], brand: [t("ব্র্যান্ড", "Brand"), BrandForm], switches: [t("সুইচ ও চ্যানেল", "Switches"), Switches], law: [t("আইন ও ন্যূনতম মজুরি", "Law and minimum wage"), LawPage], templates: [t("টেমপ্লেট", "Templates"), Templates], news: [t("ঘোষণা", "Announcements"), Announcements], health: [t("সিস্টেম", "System"), Health], log: [t("কাজের তালিকা", "Activity log"), Log] }) as Record<string, [string, () => React.ReactNode]>;
/** সুপার অ্যাডমিন। শ্রমিকের নাম, NID বা মজুরি এখানে কোথাও আসে না। */
export default function Admin() {
  const [tab, set] = useState("report"), me = useGet<any>("/api/admin/me"), pages = PAGES(), [, View] = pages[tab] ?? pages.report!;
  useEffect(() => { const f = () => set(location.hash.slice(1).split("/")[0] || "report"); f(); window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []);
  useEffect(() => { void document.querySelector(".adm nav [aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [tab, me.data]);
  if (me.error && [401, 403].includes(me.error.status)) return <main className="center"><Wordmark /><Empty title={t("সুপার অ্যাডমিন", "Super admin")} action={<a className="btn" href="/login?area=admin">{t("GeckoX দিয়ে ঢুকুন", "Sign in with GeckoX")}</a>}>{me.error.message}</Empty></main>;
  return <div className="adm"><header><Wordmark /><span className="grow" /><Languages onClick={() => chooseLang(getLang() === "bn" ? "en" : "bn")} /><Button kind="plain" onClick={() => call("POST", "/api/admin/logout").then(() => location.reload()).catch(fail)}>{t("বের হন", "Sign out")}</Button></header><nav aria-label={t("সুপার অ্যাডমিন", "Super admin")}>{Object.entries(pages).map(([k, [l]]) => <a key={k} href={`#${k}`} aria-current={k === tab ? "page" : undefined}>{l}</a>)}</nav><main><Show q={me}>{() => <><h1>{pages[tab]?.[0] ?? pages.report![0]}</h1><div className="stack"><View /></div></>}</Show></main></div>;
}
