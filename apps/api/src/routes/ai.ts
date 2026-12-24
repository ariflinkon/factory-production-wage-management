/** খাতার ছবি ও মুখে বলা কাজ থেকে খসড়া। এখান থেকে কাজের খাতায় কিছু লেখা হয় না: মানুষ দেখে /api/work/grid-এ জমা দেয়। */
import { z } from "zod";
import { After, Fail, limit, notFound, route, type Ctx } from "../lib/http.ts";
import { db } from "../lib/db.ts";
import { decodeUpload } from "../lib/files.ts";
import { aiReady, readWork, type Known } from "../lib/ai.ts";
import { orderRisk } from "./overview.ts";

const consentOf = async (x: Pick<Ctx, "db" | "me">) => ((await x.db.factory.findUniqueOrThrow({ where: { id: x.me.factoryId }, select: { settings: true } })).settings as any).ai as { at: string; by: string } | undefined;
const off = () => new Fail(404, "AI_OFF", "এই সুবিধা এখন বন্ধ আছে।", "This feature is off.");
route("get", "/api/ai", { perm: "work.write" }, async (x) => { if (!(await aiReady())) throw off(); const c = await consentOf(x); return { consent: c ?? null, risk: x.can("sales.read") ? await orderRisk(x) : null }; });
route("post", "/api/ai/consent", { perm: "settings.write", body: z.object({ on: z.boolean() }) }, async (x) => {
  if (!(await aiReady()) && x.body.on) throw off();
  const f = await x.db.factory.findUniqueOrThrow({ where: { id: x.me.factoryId }, select: { settings: true } }), { ai: old, ...rest } = f.settings as any;
  await x.db.factory.update({ where: { id: x.me.factoryId }, data: { settings: x.body.on ? { ...rest, ai: { at: new Date().toISOString(), by: x.me.name } } : rest } });
  await x.audit("ai_consent", "Factory", x.me.factoryId, { on: !!old }, { on: x.body.on });
});
route("post", "/api/ai/read", { perm: "work.write", timeout: 20_000, body: z.union([z.object({ photo: z.string() }), z.object({ text: z.string().trim().min(3, "কে কোন কাজ কত পিস করেছেন বলুন বা লিখুন।").max(3000) })]) }, async (x) => {
  if (!(await aiReady())) throw off();
  if (!(await consentOf(x))) throw new Fail(403, "AI_CONSENT", "আগে মালিককে সম্মতি দিতে হবে, কারণ শ্রমিকের নাম ও ছবি বাইরের সেবায় যাবে।", "The owner must agree first, because names and the photo go to an outside service.");
  await limit("ai|" + x.me.factoryId, 60, 86_400);
  const b = x.body, team = x.scope("work.write") === "team" ? { teamId: { in: x.me.teamIds } } : {}, links = await x.db.productStep.findMany({ orderBy: { seq: "asc" } }), sn = new Map((await x.db.step.findMany({ where: { active: true } })).map((s) => [s.id, s.name]));
  const known: Known = { workers: await x.db.worker.findMany({ where: { status: "active", ...team }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }), products: (await x.db.product.findMany({ where: { active: true }, orderBy: { sort: "asc" } })).map((p) => ({ id: p.id, name: p.name, sizes: p.sizes as string[], steps: links.filter((l) => l.productId === p.id && sn.has(l.stepId)).map((l) => ({ id: l.stepId, name: sn.get(l.stepId)! })) })) };
  const photo = "photo" in b ? decodeUpload(b.photo) : null;
  // বাইরের সেবার জন্য অপেক্ষার সময় database transaction খোলা থাকে না। ছবি কোথাও রাখা হয় না।
  return new After(async () => {
    const r = await readWork(known, photo ? { photo: { data: photo.bytes.toString("base64"), mime: photo.mime as "image/jpeg" } } : { text: (b as { text: string }).text });
    const d = await db.tenant(x.me.factoryId, (tx) => tx.aiDraft.create({ data: { kind: photo ? "photo" : "voice", input: {}, output: r as any, by: x.me.memberId } as any }));
    return { id: d.id, ...r };
  });
});
route("post", "/api/ai/drafts/:id/close", { perm: "work.write", body: z.object({ saved: z.number().int().min(0).max(300) }) }, async (x) => {
  const r = await x.db.aiDraft.updateMany({ where: { id: x.p.id!, by: x.me.memberId }, data: { status: x.body.saved ? "used" : "dropped" } }); if (!r.count) throw notFound();
  await x.audit("ai_draft", "AiDraft", x.p.id!, null, { saved: x.body.saved });
});
