import { z } from "zod";
import { addDays, isDate } from "@k/core";
import { bad, conflict, Fail, notFound, route, zDate, zId, type Ctx } from "../lib/http.ts";
import { db } from "../lib/db.ts";
import { open, seal } from "../lib/crypto.ts";
import { addTemplate, settingsOf, templateOf } from "../lib/setup.ts";
import { TEMPLATES } from "../lib/templates.ts";
import { decodeUpload, getRaw, saveFile } from "../lib/files.ts";
import { notify } from "../lib/notify.ts";
import { recheckMissingRates } from "../lib/work.ts";

/** ছোট তালিকাগুলোর একই রকম CRUD। মোছা মানে বন্ধ করা, ইতিহাস থাকে। */
function simple(path: string, model: string, entity: string, perm: { read?: any; write: any }, schema: z.ZodObject<any>, orderBy: object = { createdAt: "asc" }) {
  const m = (x: Ctx) => (x.db as any)[model];
  route("get", path, { perm: perm.read }, (x) => m(x).findMany({ orderBy }));
  route("post", path, { perm: perm.write, body: schema }, async (x) => { const r = await m(x).create({ data: x.body }); await x.audit("create", entity, r.id, null, x.body); return r; });
  route("put", `${path}/:id`, { perm: perm.write, body: schema.partial() }, async (x) => {
    const old = await m(x).findUnique({ where: { id: x.p.id } }); if (!old) throw notFound();
    const r = await m(x).update({ where: { id: x.p.id }, data: x.body }); await x.audit("update", entity, r.id, old, x.body); return r;
  });
}
const name = z.string().trim().min(1, "নাম লিখুন।").max(120);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "সময় ০৮:০০ এভাবে দিন।");
simple("/api/units", "unit", "Unit", { read: "production.read", write: "settings.write" }, z.object({ name, address: z.string().max(300).nullish(), active: z.boolean().default(true) }));
simple("/api/teams", "team", "Team", { read: "worker.read", write: "worker.write" }, z.object({ name, unitId: zId.nullish(), split: z.enum(["equal", "attendance", "fixed"]).default("equal"), shares: z.record(z.string(), z.number().min(0).max(100)).default({}), active: z.boolean().default(true) }));
simple("/api/shifts", "shift", "Shift", { read: "worker.read", write: "worker.write" }, z.object({ name, start: time, end: time, breakMin: z.number().int().min(0).max(240).default(60), active: z.boolean().default(true) }));
simple("/api/steps", "step", "Step", { read: "production.read", write: "production.write" }, z.object({ name, nameEn: z.string().max(120).nullish(), sort: z.number().int().default(0), active: z.boolean().default(true) }), { sort: "asc" });
simple("/api/holidays", "holiday", "Holiday", { read: "worker.read", write: "leave.write" }, z.object({ date: zDate, name, kind: z.enum(["festival", "other"]).default("festival") }), { date: "asc" });
route("delete", "/api/holidays/:id", { perm: "leave.write" }, async (x) => { await x.db.holiday.delete({ where: { id: x.p.id! } }); await x.audit("delete", "Holiday", x.p.id!); });

/** ---------- পণ্য ---------- */
const zProduct = z.object({ name, nameEn: z.string().max(120).nullish(), unit: z.string().trim().min(1).max(20).default("পিস"), sizes: z.array(z.string().trim().min(1).max(20)).max(40).default([]), colors: z.array(z.string().trim().min(1).max(30)).max(40).default([]), salePrice: z.number().int().min(0).nullish(), active: z.boolean().default(true), steps: z.array(zId).min(1, "অন্তত একটি ধাপ বাছুন।") });
route("get", "/api/products", { perm: "production.read" }, async (x) => {
  const [ps, st] = await Promise.all([x.db.product.findMany({ orderBy: [{ active: "desc" }, { sort: "asc" }, { createdAt: "asc" }] }), x.db.productStep.findMany({ orderBy: { seq: "asc" } })]);
  return ps.map(({ salePrice, ...p }) => ({ ...p, ...(x.can("sales.read") ? { salePrice } : {}), steps: st.filter((s) => s.productId === p.id).map((s) => s.stepId) }));
});
async function saveProduct(x: Ctx<z.infer<typeof zProduct>>, id?: string) {
  const { steps, ...d } = x.body;
  const p = id ? await x.db.product.update({ where: { id }, data: { ...d, isSample: false } as any }) : await x.db.product.create({ data: d as any });
  const old = await x.db.productStep.findMany({ where: { productId: p.id } });
  await x.db.productStep.deleteMany({ where: { productId: p.id } });
  await x.db.productStep.createMany({ data: steps.map((stepId, seq) => ({ productId: p.id, stepId, seq })) as any });
  await x.audit(id ? "update" : "create", "Product", p.id, id ? { steps: old.map((o) => o.stepId) } : null, x.body);
  return p;
}
route("post", "/api/products", { perm: "production.write", body: zProduct }, (x) => saveProduct(x));
route("put", "/api/products/:id", { perm: "production.write", body: zProduct }, (x) => saveProduct(x, x.p.id!));

/** ---------- রেট ---------- */
const rateE4 = z.number().int().min(1, "রেট শূন্যের বেশি হতে হবে।").max(2_000_000_000);
const zRate = z.object({
  productId: zId, stepId: zId, size: z.string().max(20).nullish(), grade: z.string().max(20).nullish(), from: zDate, rateE4,
  slabs: z.array(z.object({ upToM: z.number().int().positive().nullable(), rateE4 })).max(10).nullish(), slabBasis: z.enum(["day", "week", "period"]).default("day"), repairRateE4: rateE4.nullish(), note: z.string().max(200).nullish(),
});
function checkSlabs(s: { upToM: number | null }[] | null | undefined) {
  if (!s?.length) return;
  if (s.at(-1)!.upToM !== null || s.slice(0, -1).some((v, i) => v.upToM === null || (i > 0 && v.upToM <= s[i - 1]!.upToM!))) throw bad("স্ল্যাবের সীমা ছোট থেকে বড় দিন, শেষেরটি খালি রাখুন।", "Order slab limits from small to large and leave the last open.");
}
/** লক হওয়া মজুরির দিনে রেট বদলালে পুরোনো হিসাব বদলে যেত। সেখানে রেটই না থাকলে বসানো যায়। */
async function rateDateFree(x: Ctx, r: { productId: string; stepId: string; size?: string | null; grade?: string | null; from: string }) {
  const last = await x.db.wageRun.findFirst({ where: { status: { in: ["approved", "part_paid", "paid", "locked"] }, to: { gte: r.from } }, orderBy: { to: "desc" } });
  if (!last) return;
  const covered = await x.db.rateCard.findFirst({ where: { productId: r.productId, stepId: r.stepId, status: "approved", from: { lte: last.to } } });
  if (covered) throw new Fail(423, "RATE_LOCKED", `${last.to} পর্যন্ত মজুরি চূড়ান্ত। নতুন রেট ${addDays(last.to, 1)} বা তার পর থেকে দিন।`, `Wages are final up to ${last.to}. Start the new rate from ${addDays(last.to, 1)}.`, { from: addDays(last.to, 1) });
}
route("get", "/api/rates", { perm: "rate.read" }, (x) => x.db.rateCard.findMany({ orderBy: [{ from: "desc" }, { createdAt: "desc" }] }));
route("post", "/api/rates", { perm: "rate.propose", body: zRate }, async (x) => {
  checkSlabs(x.body.slabs);
  const own = x.can("rate.write");
  if (own) await rateDateFree(x, x.body);
  const r = await x.db.rateCard.create({ data: { ...x.body, size: x.body.size || null, grade: x.body.grade || null, slabs: x.body.slabs?.length ? x.body.slabs : undefined, status: own ? "approved" : "proposed", proposedBy: x.me.memberId, approvedBy: own ? x.me.memberId : null } as any });
  await x.audit(own ? "create" : "propose", "RateCard", r.id, null, x.body);
  await notify(x, ["owner"], "rate", own ? "রেট বদলেছে" : "রেটের প্রস্তাব এসেছে", `${x.me.name} নতুন রেট দিয়েছেন, ${x.body.from} থেকে।`, "/rates");
  if (own) await recheckMissingRates(x);
  return r;
});
route("post", "/api/rates/:id/decide", { perm: "rate.write", body: z.object({ ok: z.boolean() }) }, async (x) => {
  const r = await x.db.rateCard.findUnique({ where: { id: x.p.id! } });
  if (!r || r.status !== "proposed") throw notFound();
  if (x.body.ok) await rateDateFree(x, r);
  await x.db.rateCard.update({ where: { id: r.id }, data: { status: x.body.ok ? "approved" : "refused", approvedBy: x.me.memberId } });
  await x.audit(x.body.ok ? "approve" : "refuse", "RateCard", r.id, null, { rateE4: r.rateE4, from: r.from });
  if (x.body.ok) await recheckMissingRates(x);
});
const raise = (r: number, pctBp: number) => Math.max(1, Math.round((r * (10_000 + pctBp)) / 10_000));
route("post", "/api/rates/raise", { perm: "rate.write", body: z.object({ pctBp: z.number().int().min(-5000).max(10_000), from: zDate, productId: zId.nullish(), save: z.boolean().default(false) }) }, async (x) => {
  const cards = await x.db.rateCard.findMany({ where: { status: "approved", from: { lte: x.body.from }, ...(x.body.productId ? { productId: x.body.productId } : {}) }, orderBy: { from: "desc" } });
  const seen = new Set<string>(), now = cards.filter((c) => { const k = [c.productId, c.stepId, c.size, c.grade].join("|"); return !seen.has(k) && seen.add(k); });
  const list = now.map((c) => ({ productId: c.productId, stepId: c.stepId, size: c.size, grade: c.grade, before: c.rateE4, after: raise(c.rateE4, x.body.pctBp), slabs: (c.slabs as any[] | null)?.map((s) => ({ ...s, rateE4: raise(s.rateE4, x.body.pctBp) })) ?? undefined, slabBasis: c.slabBasis, repairRateE4: c.repairRateE4 && raise(c.repairRateE4, x.body.pctBp) }));
  if (!x.body.save) return { list };
  for (const c of now) await rateDateFree(x, { ...c, from: x.body.from });
  await x.db.rateCard.createMany({ data: list.map(({ before: _b, after, ...c }) => ({ ...c, rateE4: after, from: x.body.from, approvedBy: x.me.memberId, note: "একসাথে বাড়ানো" })) as any });
  await x.audit("raise", "RateCard", null, null, { pctBp: x.body.pctBp, from: x.body.from, count: list.length });
  return { list, saved: list.length };
});

/** ---------- কারখানার সেটিংস ---------- */
route("get", "/api/settings", { perm: "rate.read" }, async (x) => {
  const f = await x.db.factory.findUniqueOrThrow({ where: { id: x.me.factoryId }, select: { name: true, nameEn: true, kind: true, mode: true, address: true, phoneEnc: true, modules: true, settings: true, setupStep: true, logoFile: true, locale: true } });
  const s = await settingsOf(x.db, x.me.factoryId);
  const law = await x.db.lawVersion.findFirst({ where: { from: { lte: x.today } }, orderBy: [{ from: "desc" }, { createdAt: "desc" }] });
  const { settings, phoneEnc, ...rest } = f;
  return { ...rest, phone: open(phoneEnc), access: (settings as any).access ?? {}, pf: (settings as any).pf ?? { on: false, workerBp: 0, factoryBp: 0 }, wage: s.wage, law: s.law, lawOwn: (settings as any).law ?? {}, lawSource: law ? { from: law.from, source: law.source } : null, minimumWages: await x.db.minimumWage.findMany({ orderBy: [{ sector: "asc" }, { grade: "asc" }] }), minimumSector: (settings as any).minimumSector ?? null };
});
const zSettings = z.object({
  name: name.optional(), nameEn: z.string().max(120).nullish(), address: z.string().max(300).nullish(), phone: z.string().max(20).nullish(), mode: z.enum(["simple", "full"]).optional(), modules: z.array(z.string().max(30)).optional(), setupStep: z.number().int().min(0).max(9).optional(), locale: z.enum(["bn", "en"]).optional(),
  access: z.record(z.string(), z.boolean()).optional(), wage: z.record(z.string(), z.any()).optional(), law: z.record(z.string(), z.any()).optional(), pf: z.object({ on: z.boolean(), workerBp: z.number().int().min(0).max(1500), factoryBp: z.number().int().min(0).max(1500) }).optional(), minimumSector: z.string().nullish(), logo: z.string().optional(),
});
route("put", "/api/settings", { perm: "settings.write", body: zSettings }, async (x) => {
  const { access, wage, law, pf, minimumSector, phone, logo, ...own } = x.body;
  const f = await x.db.factory.findUniqueOrThrow({ where: { id: x.me.factoryId }, select: { settings: true } });
  const cur = f.settings as any;
  const base = await settingsOf(x.db, x.me.factoryId);
  const sane = (patch: Record<string, unknown> | undefined, like: any) => {
    for (const [k, v] of Object.entries(patch ?? {})) if (!(k in like) || (v !== null && typeof v !== typeof like[k]) || (typeof v === "number" && (!Number.isFinite(v) || v < 0))) throw bad("সেটিংসের একটি মান ঠিক নেই।", `Setting ${k} is not valid.`);
    return patch;
  };
  const lawNext = { ...cur.law, ...sane(law, base.law) };
  for (const k of Object.keys(lawNext)) if (lawNext[k] === null) delete lawNext[k];
  const settings = { ...cur, access: { ...cur.access, ...access }, wage: { ...cur.wage, ...sane(wage, base.wage) }, law: lawNext, ...(pf ? { pf } : {}), ...(minimumSector !== undefined ? { minimumSector } : {}) };
  const logoFile = logo ? (await saveFile(x.db, x.me.factoryId, decodeUpload(logo, { max: 1_000_000 }), "logo", null, x.me.memberId)).id : undefined;
  await x.db.factory.update({ where: { id: x.me.factoryId }, data: { ...own, ...(phone !== undefined ? { phoneEnc: phone ? seal(phone) : null } : {}), ...(logoFile ? { logoFile } : {}), settings }, select: { id: true } });
  await x.audit("update", "Settings", null, { wage: cur.wage, law: cur.law, access: cur.access }, { ...own, access, wage, law, pf });
});
route("get", "/api/files/:id", {}, async (x) => {
  const f = await x.db.storedFile.findUnique({ where: { id: x.p.id! } });
  if (!f) throw notFound();
  if (f.purpose === "photo") x.need("photo.read");
  else if (["document", "fitness"].includes(f.purpose)) x.need("private.read");
  else if (["order", "quality"].includes(f.purpose)) x.need("production.read");
  if (f.purpose === "photo" && x.scope("photo.read") === "team") {
    const w = await x.db.worker.findUnique({ where: { id: f.subjectId! } });
    if (!w?.teamId || !x.me.teamIds.includes(w.teamId)) throw notFound();
  }
  if (["photo", "document", "fitness"].includes(f.purpose) && f.subjectId) await x.db.privateView.create({ data: { by: x.me.memberId, byName: x.me.name, workerId: f.subjectId, field: f.purpose } as any });
  return new Response(new Uint8Array(await getRaw(f.path)), { headers: { "Content-Type": f.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": f.mime === "application/pdf" ? "attachment" : "inline" } });
});

/** ---------- প্রথম সেটআপ ---------- */
route("get", "/api/templates", { perm: "production.read" }, async () => {
  const own = await db.platform.factoryTemplate.findMany({ where: { active: true }, orderBy: { sort: "asc" } });
  return own.length ? own.map((t) => ({ kind: t.kind, name: t.name, nameEn: t.nameEn })) : Object.entries(TEMPLATES).map(([kind, t]) => ({ kind, name: t.name, nameEn: t.nameEn }));
});
async function clearSamples(x: Ctx) {
  const ps = await x.db.product.findMany({ where: { isSample: true } });
  let kept = 0;
  for (const p of ps) {
    const used = (await x.db.workEntry.count({ where: { productId: p.id } })) + (await x.db.lot.count({ where: { productId: p.id } })) + (await x.db.orderLine.count({ where: { productId: p.id } })) + (await x.db.rateCard.count({ where: { productId: p.id } })) + (await x.db.bomVersion.count({ where: { productId: p.id } }));
    if (used) { kept++; continue; }
    await x.db.productStep.deleteMany({ where: { productId: p.id } });
    await x.db.product.delete({ where: { id: p.id } });
  }
  const steps = await x.db.step.findMany({ where: { isSample: true } });
  for (const s of steps) if (!(await x.db.productStep.count({ where: { stepId: s.id } })) && !(await x.db.workEntry.count({ where: { stepId: s.id } })) && !(await x.db.rateCard.count({ where: { stepId: s.id } }))) await x.db.step.delete({ where: { id: s.id } });
  return { kept };
}
route("post", "/api/setup/kind", { perm: "settings.write", body: z.object({ kind: z.string().max(30) }) }, async (x) => {
  if (await x.db.workEntry.count()) throw conflict("কাজ লেখা শুরু হয়ে গেছে। নতুন ধাপ ও পণ্য নিজে যোগ করুন।", "Work has started. Add steps and products by hand.");
  await clearSamples(x);
  await addTemplate(x.db, await templateOf(x.body.kind));
  await x.db.factory.update({ where: { id: x.me.factoryId }, data: { kind: x.body.kind, setupStep: 1 }, select: { id: true } });
  await x.audit("setup_kind", "Factory", x.me.factoryId, null, x.body);
});
route("post", "/api/setup/clear-samples", { perm: "settings.write" }, async (x) => { const r = await clearSamples(x); await x.audit("clear_samples", "Factory", x.me.factoryId); return r; });

/** ---------- সাপোর্টকে দেখার অনুমতি ---------- */
route("post", "/api/support-access", { perm: "settings.write", body: z.object({ id: zId, ok: z.boolean() }) }, async (x) => {
  const r = await db.platform.supportAccess.updateMany({ where: { id: x.body.id, factoryId: x.me.factoryId, status: x.body.ok ? "asked" : { in: ["asked", "allowed"] } }, data: { status: x.body.ok ? "allowed" : "refused", decidedAt: new Date(), expiresAt: x.body.ok ? new Date(x.now + 86_400_000) : null } });
  if (!r.count) throw notFound();
  await x.audit(x.body.ok ? "allow_support" : "refuse_support", "SupportAccess", x.body.id);
});
route("get", "/api/support-access", { perm: "settings.write" }, (x) => db.platform.supportAccess.findMany({ where: { factoryId: x.me.factoryId }, orderBy: { createdAt: "desc" }, take: 20 }));
export const validDate = (d: string) => { if (!isDate(d)) throw bad("তারিখ ঠিক নয়।", "The date is not valid."); return d; };
