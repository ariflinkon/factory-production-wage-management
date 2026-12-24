/** GeckoX Hub থেকে আসা signed call: সেটআপ, প্যাকেজ বদল, দূর থেকে logout। চুক্তি: docs/online-tools.md */
import { api, parse } from "../lib/http.ts";
import { z } from "zod";
import { db } from "../lib/db.ts";
import { config } from "../lib/config.ts";
import { platformSetting, publicBrand } from "../lib/platform.ts";
import { applyAccess, fromHub, refreshAccess } from "../lib/geckox.ts";
import { createFactory } from "../lib/setup.ts";
import { TEMPLATES } from "../lib/templates.ts";

const owner = (d: any) => db.platform.factory.findUnique({ where: { ownerExternalId: String(d.user) } });
const kinds = async () => { const own = await db.platform.factoryTemplate.findMany({ where: { active: true }, orderBy: { sort: "asc" } }); return own.length ? own : Object.entries(TEMPLATES).map(([kind, t]) => ({ kind, name: t.name, nameEn: t.nameEn })); };
api.post("/site/setup", async (c) => {
  const d = await fromHub(c), f = await owner(d), en = d.locale === "en";
  if (f && !f.deletedAt) return c.json({ ready: true });
  return c.json({ ready: false, member: false, fields: [{ name: "kind", type: "choice", label: en ? "Kind of factory" : "কারখানার ধরন", hint: en ? "Steps and sample products are filled in for you." : "ধাপ ও নমুনা পণ্য নিজে থেকে বসবে।", options: (await kinds()).map((k) => ({ value: k.kind, label: en ? k.nameEn : k.name })) }] });
});
api.post("/site/setup/save", async (c) => {
  const d = await fromHub(c), en = d.locale === "en", a = z.object({ company: z.string().trim().min(1).max(120), kind: z.string().max(30) }).safeParse(d.answers), list = await kinds();
  if (!a.success || !list.some((k) => k.kind === a.data.kind)) return c.json({ errors: { ...(a.success || a.data ? {} : { "answers.company": [en ? "Enter the factory name." : "কারখানার নাম লিখুন।"] }), "answers.kind": [en ? "Pick the kind of factory." : "কারখানার ধরন বাছুন।"] } }, 422);
  const old = await owner(d);
  if (old?.deletedAt) return c.json({ errors: { "answers.company": [en ? "This account is being deleted. Contact support." : "এই account মোছা হচ্ছে। সাপোর্টে জানান।"] } }, 422);
  const o = await db.platform.ownerAccount.upsert({ where: { externalId: String(d.user) }, create: { externalId: String(d.user), name: a.data.company }, update: {} });
  const f = await createFactory({ ownerExternalId: String(d.user), owner: o, name: a.data.company, kind: a.data.kind });
  await applyAccess(f.id, d.access ?? null);
  return c.json({ ok: true });
});
api.post("/site/access-changed", async (c) => { const d = parse(z.object({ user: z.number() }).loose(), await fromHub(c)), f = await owner(d); if (f) await refreshAccess(f.id, true).catch(() => undefined); return c.json({ ok: true }); });
api.post("/site/sign-out", async (c) => { const d = await fromHub(c), o = await db.platform.ownerAccount.findUnique({ where: { externalId: String(d.user) } }); if (o) await db.platform.session.updateMany({ where: { ownerId: o.id, revokedAt: null }, data: { revokedAt: new Date() } }); return c.json({ ok: true }); });
/** GeckoX-এর login পাতা ও ইমেইল আমাদের নাম, লোগো ও রঙে দেখায়। mail PNG হতে হয়, কারণ ইমেইলে SVG দেখায় না। */
api.post("/site/face", async (c) => {
  await fromHub(c); const b = await publicBrand(), raw = await platformSetting("brand"), at = (p: string | null) => p && config.appUrl + p;
  return c.json({ name: b.name, name_en: b.nameEn, pictures: { light: at(b.logoLight), dark: at(b.logoDark), icon: at(b.icon), favicon: at(b.favicon), mail: raw.logoLight?.mime === "image/png" ? at(b.logoLight) : null }, colours: { main: b.color, accent: "#f28c4b", deep: "#263340", ground: "#f4f5f6", ink: "#1a2027" } });
});
