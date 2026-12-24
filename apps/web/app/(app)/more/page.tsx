"use client";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { t } from "@k/ui";
import { useMe } from "@/lib/hooks";
import { allowed, GROUPS, NAV } from "@/lib/nav";
import { Page } from "@/lib/page";
import { ROLE, word } from "@/lib/words";
import { signOut } from "@/lib/signout";
export default function More() {
  const { me } = useMe();
  return <Page title={me.me.name}><p className="muted">{word(ROLE, me.me.role)}, {me.factory.name}</p>{(Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map((g) => { const l = NAV.filter((i) => i.group === g && allowed(me, i) && i.href !== "/"); return l.length ? <section className="sheet pad0" key={g}><h2>{GROUPS[g]()}</h2><ul className="list">{l.map((i) => <li key={i.href}><Link className="item" href={i.href}><i.icon size={22} aria-hidden /><span className="grow">{i.label()}</span></Link></li>)}</ul></section> : null; })}<section className="sheet pad0"><button type="button" className="item" onClick={signOut}><LogOut size={22} aria-hidden /><span className="grow">{t("বের হন", "Sign out")}</span></button></section></Page>;
}
