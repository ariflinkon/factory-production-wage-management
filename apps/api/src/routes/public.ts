/** login ছাড়া খোলা পেজের API। token সবসময় POST body-তে, তাই URL বা log-এ যায় না। */
import { billHtml, quoteHtml } from "../print/sales.ts";
import { billDoc } from "./sales.ts";
import { quoteDoc } from "./costing.ts";
import { printFile } from "./docs.ts";
import { z } from "zod";
import type { Context } from "hono";
import { addDays, addMonths, dhaka } from "@k/core";
import { config } from "../lib/config.ts";
import { api, clientIp, Fail, limit, parse, readJson, zDate } from "../lib/http.ts";
import { db } from "../lib/db.ts";
import { hash } from "../lib/crypto.ts";
import { balances } from "../lib/ledger.ts";
import { notify } from "../lib/notify.ts";
import { slipDocs, slipFile } from "./docs.ts";
import { FINAL } from "../lib/wagerun.ts";

export const ended = () => new Fail(404, "LINK_ENDED", "এই লিংক আর চলে না। কারখানা থেকে নতুন লিংক নিন।", "This link no longer works. Ask the factory for a new one.");
export async function useLink(c: Context, kinds: string[]) {
  await limit("link|" + clientIp(c), 120, 300);
  const b = parse(z.object({ token: z.string().max(100) }).loose(), await readJson(c));
  const l = await db.platform.publicLink.findUnique({ where: { tokenHash: hash(b.token) } });
  if (!l || !kinds.includes(l.kind) || l.revokedAt || (l.expiresAt && l.expiresAt < new Date())) throw ended();
  const f = await db.platform.factory.findUnique({ where: { id: l.factoryId } });
  if (!f || f.deletedAt) throw ended();
  await db.platform.publicLink.update({ where: { id: l.id }, data: { lastSeenAt: new Date(), views: { increment: 1 } } });
  c.header("Cache-Control", "no-store"); c.header("X-Robots-Tag", "noindex, nofollow");
  return { l, f, b: b as Record<string, unknown> };
}
const json = (c: Context, v: unknown) => c.json(JSON.parse(JSON.stringify(v)));
api.post("/api/public/worker", async (c) => {
  const { l, f } = await useLink(c, ["worker"]);
  const today = dhaka(Date.now()).date, from = addMonths(today, -2), id = l.targetId;
  return json(c, await db.tenant(l.factoryId, async (tx) => {
    const w = await tx.worker.findUnique({ where: { id } });
    if (!w || w.anonymisedAt) throw ended();
    const [work, products, steps, slips, loans, attendance, disputes] = await Promise.all([
      tx.workEntry.findMany({ where: { workerId: id, date: { gte: from }, status: { notIn: ["returned"] } }, orderBy: [{ date: "desc" }, { receivedAt: "desc" }], take: 400 }), tx.product.findMany(), tx.step.findMany(),
      tx.wageSlip.findMany({ where: { workerId: id }, orderBy: { createdAt: "desc" }, take: 12 }), tx.loan.findMany({ where: { workerId: id, status: "active" } }), tx.attendance.findMany({ where: { workerId: id, date: { gte: addDays(today, -31) } }, orderBy: { date: "desc" } }), tx.dispute.findMany({ where: { workerId: id }, orderBy: { createdAt: "desc" }, take: 20 }),
    ]);
    const runs = new Map((await tx.wageRun.findMany({ where: { id: { in: slips.map((s) => s.runId) } } })).map((r) => [r.id, r]));
    const pn = new Map(products.map((p) => [p.id, p])), sn = new Map(steps.map((s) => [s.id, s.name]));
    const adv = await balances(tx, "advance", loans.map((x) => x.id)), due = (await balances(tx, "wage", [id])).get(id) ?? 0;
    return {
      factory: f.name, worker: { name: w.name, code: w.code, designation: w.designation }, due, advance: [...adv.values()].reduce((a, b) => a + b, 0),
      work: work.map((e) => ({ id: e.id, date: e.date, product: pn.get(e.productId)?.name, unit: pn.get(e.productId)?.unit, step: sn.get(e.stepId), size: e.size, goodM: e.goodM, rejectM: e.rejectM, repairM: e.repairM, status: e.status, kind: e.kind })),
      attendance: attendance.map((a) => ({ date: a.date, status: a.status, otMin: a.otMin })),
      slips: slips.filter((s) => FINAL.includes(runs.get(s.runId)!.status)).map((s) => ({ id: s.id, from: runs.get(s.runId)!.from, to: runs.get(s.runId)!.to, lines: s.lines, gross: s.gross, cuts: s.cuts, prior: s.prior, loanCut: s.loanCut, net: s.net, carry: s.carry, paid: s.paid })),
      disputes: disputes.map((d) => ({ id: d.id, date: d.date, about: d.about, text: d.text, status: d.status, answer: d.answer })), today,
    };
  }));
});
api.post("/api/public/dispute", async (c) => {
  const { l, b } = await useLink(c, ["worker"]);
  await limit("dispute|" + l.id, 10, 86_400);
  const d = parse(z.object({ date: zDate, about: z.string().trim().min(1, "কোন কাজ, বাছুন।").max(120), text: z.string().trim().min(3, "কী ভুল আছে লিখুন।").max(500) }).loose(), b);
  await db.tenant(l.factoryId, async (tx) => {
    await tx.dispute.create({ data: { workerId: l.targetId, date: d.date, about: d.about, text: d.text } as any });
    const w = await tx.worker.findUniqueOrThrow({ where: { id: l.targetId } });
    await notify({ db: tx }, ["owner", "manager"], "dispute", "হিসাবে ভুল জানিয়েছে", `${w.name} (${w.code}): ${d.about}`, "/disputes");
  });
  return c.json({ ok: true });
});
/** স্লিপ: শ্রমিকের নিজের লিংক থেকে, অথবা শেয়ার করা এক স্লিপের লিংক থেকে */
api.post("/api/public/slip", async (c) => {
  const { l, b } = await useLink(c, ["worker", "slip", "invoice", "delivery", "quotation"]), me = { factoryId: l.factoryId } as any;
  if (l.kind === "quotation") { const q = await db.tenant(l.factoryId, (tx) => quoteDoc({ db: tx, me }, l.targetId)); if (b.file) { await limit("file|" + clientIp(c), 30, 300); return printFile(quoteHtml(q), "a4", "pdf", "quotation"); } const { factory: f, ...doc } = q; return json(c, { kind: l.kind, factory: { name: f.name, logo: f.logo }, doc }); }
  if (l.kind === "invoice" || l.kind === "delivery") { const kind = l.kind, r = await db.tenant(l.factoryId, (tx) => billDoc({ db: tx, me }, kind, l.targetId)), doc = { ...r, party: { ...r.party, phone: null } }; if (b.file) { await limit("file|" + clientIp(c), 30, 300); return printFile(billHtml(doc, "a4"), "a4", "pdf", kind); } const { factory: f, ...rest } = doc; return json(c, { kind, factory: { name: f.name, logo: f.logo }, doc: rest }); }
  const id = l.kind === "slip" ? l.targetId : parse(z.object({ slip: z.uuid() }).loose(), b).slip;
  const docs = await db.tenant(l.factoryId, async (tx) => {
    const s = await tx.wageSlip.findFirst({ where: { id, ...(l.kind === "worker" ? { workerId: l.targetId } : {}) } });
    const run = s && (await tx.wageRun.findUnique({ where: { id: s.runId } }));
    if (!run || !FINAL.includes(run.status)) throw ended();
    return slipDocs({ db: tx, me: { factoryId: l.factoryId } as any }, { id });
  });
  if (b.file) { await limit("file|" + clientIp(c), 30, 300); return slipFile(docs, "a5"); }
  const { factory, ...s } = docs[0]!;
  return json(c, { kind: "slip", factory: { name: factory.name, logo: factory.logo }, slip: s });
});
/** Android অ্যাপের ছোট ঠিকানা, যাতে সুপারভাইজারকে মুখে বলা যায়। দোকানে উঠলে শুধু APP_DOWNLOAD_URL বদলাবে। */
api.get("/app", (c) => { c.header("Cache-Control", "no-store"); return config.appDownload ? c.redirect(config.appDownload) : c.text("Not found", 404); });
