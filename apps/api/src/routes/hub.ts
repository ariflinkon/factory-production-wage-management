/** GeckoX Hub থেকে আসা signed call: সেটআপ, প্যাকেজ বদল, দূর থেকে logout। চুক্তি: docs/online-tools.md */
import { api, Fail, parse } from "../lib/http.ts";
import { z } from "zod";
import { db } from "../lib/db.ts";
import { brandBack, brandPage, face, FONTS, saveBrand } from "../lib/brand.ts";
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
api.post("/site/face", async (c) => { await fromHub(c); return c.json(await face()); });
/** GeckoX-এর অ্যাডমিনের Branding পাতা। সেখানে ভুলের কথা ইংরেজিতে, message-এ যায়। */
const zHex = z.string().regex(/^#[0-9a-fA-F]{6}$/).nullish(), zTitle = z.string().trim().max(80).nullish(), pick = (k: "font" | "fontEn") => z.enum(Object.keys(FONTS[k]) as [string, ...string[]]).nullish();
const zLook = z.object({ name: z.string().trim().min(2).max(60), name_en: z.string().trim().min(2).max(60), title: zTitle, title_en: zTitle, main: zHex, accent: zHex, font: pick("font"), font_en: pick("fontEn"), pictures: z.partialRecord(z.enum(["light", "dark", "icon", "favicon", "mail", "app"]), z.string().max(2_900_000).nullable()).optional() });
const PIC: Record<string, string> = { light: "logoLight", dark: "logoDark" }, title = (v: string | null | undefined) => (v === undefined ? undefined : v || null);
api.post("/site/admin/branding", async (c) => { await fromHub(c); return c.json(await brandPage()); });
api.post("/site/admin/branding/save", async (c) => {
  const r = zLook.safeParse(await fromHub(c));
  if (!r.success) return c.json({ message: `Not saved: ${r.error.issues[0]!.path.join(".")} is not right.` }, 422);
  const { pictures, ...d } = r.data;
  try { await saveBrand({ name: d.name, nameEn: d.name_en, title: title(d.title), titleEn: title(d.title_en), color: d.main ?? undefined, accent: d.accent ?? undefined, font: d.font ?? undefined, fontEn: d.font_en ?? undefined, ...Object.fromEntries(Object.entries(pictures ?? {}).map(([k, v]) => [PIC[k] ?? k, v])) }, "geckox.net"); } catch (e) { if (e instanceof Fail) return c.json({ message: e.en }, 422); throw e; }
  return c.json(await brandPage());
});
api.post("/site/admin/branding/back", async (c) => { await fromHub(c); return (await brandBack("geckox.net")) ? c.json(await brandPage()) : c.json({ message: "There is no look before this one." }, 422); });
