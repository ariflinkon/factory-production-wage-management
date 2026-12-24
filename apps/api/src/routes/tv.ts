/** ফ্লোরের TV: আলাদা বাতিলযোগ্য লিংক। শ্রমিকের নাম, মজুরি বা তুলনা এখানে কখনো যায় না। */
import { z } from "zod";
import { dhaka } from "@k/core";
import { api, clientIp, conflict, limit, notFound, parse, readJson, route, zId, type Ctx } from "../lib/http.ts";
import { db } from "../lib/db.ts";
import { config } from "../lib/config.ts";
import { randomInt } from "node:crypto";
import { hash, open, same, seal, token } from "../lib/crypto.ts";
import { lotBoard } from "./overview.ts";
import { ended, useLink } from "./public.ts";

const codeKey = (code: string) => hash("tv|" + code);
/** TV-তে লম্বা লিংক লেখা কঠিন, তাই TV একটি ছোট কোড দেখায় আর মালিক নিজের ফোন বা কম্পিউটারে সেটি লেখেন */
api.post("/api/public/tv/start", async (c) => {
  await limit("tvstart|" + clientIp(c), 30, 600); const code = String(randomInt(0, 1_000_000)).padStart(6, "0"), secret = token(24);
  await db.platform.loginTicket.deleteMany({ where: { codeHash: codeKey(code), kind: "tv", expiresAt: { lt: new Date() } } });
  await db.platform.loginTicket.create({ data: { codeHash: codeKey(code), kind: "tv", data: { secret: hash(secret) }, expiresAt: new Date(Date.now() + 15 * 60_000) } });
  c.header("Cache-Control", "no-store"); return c.json({ code, secret });
});
api.post("/api/public/tv/claim", async (c) => {
  await limit("tvclaim|" + clientIp(c), 600, 600); const b = parse(z.object({ code: z.string().max(6), secret: z.string().max(100) }), await readJson(c)), w = await db.platform.loginTicket.findFirst({ where: { codeHash: codeKey(b.code), kind: "tv", expiresAt: { gt: new Date() } } });
  if (!w || !same((w.data as any).secret, hash(b.secret))) throw ended();
  c.header("Cache-Control", "no-store"); if (!w.usedAt) return c.json({ wait: true });
  await db.platform.loginTicket.delete({ where: { id: w.id } }); return c.json({ token: open((w.data as any).token) });
});

route("get", "/api/tv", { perm: "settings.write", feature: "production" }, async (x) => (await db.platform.publicLink.findMany({ where: { factoryId: x.me.factoryId, kind: "tv", revokedAt: null }, orderBy: { createdAt: "desc" } })).map((l) => ({ id: l.id, label: l.label, createdAt: l.createdAt, lastSeenAt: l.lastSeenAt, unitId: l.targetId === x.me.factoryId ? null : l.targetId })));
route("post", "/api/tv", { perm: "settings.write", feature: "production", body: z.object({ label: z.string().trim().min(1, "কোথায় লাগবে লিখুন, যেমন সেলাই ফ্লোর।").max(60), unitId: zId.nullish(), code: z.string().regex(/^\d{6}$/, "TV-তে দেখানো ৬ সংখ্যার কোড লিখুন।").nullish() }) }, async (x) => {
  if (x.body.code) await limit("tvcode|" + x.me.factoryId, 20, 3600);
  const wait = x.body.code ? await db.platform.loginTicket.findFirst({ where: { codeHash: codeKey(x.body.code), kind: "tv", usedAt: null, expiresAt: { gt: new Date() } } }) : null; if (x.body.code && !wait) throw notFound("এই কোড মেলেনি বা সময় শেষ। TV-তে এখন যে কোড আছে সেটি লিখুন।", "That code is wrong or has expired.");
  if (x.body.unitId && !(await x.db.unit.count({ where: { id: x.body.unitId } }))) throw notFound();
  if ((await db.platform.publicLink.count({ where: { factoryId: x.me.factoryId, kind: "tv", revokedAt: null } })) >= 20) throw conflict("২০টির বেশি TV লিংক রাখা যায় না। পুরোনোটি বন্ধ করুন।", "At most 20 TV links. Turn an old one off.");
  const t = token(24), l = await db.platform.publicLink.create({ data: { factoryId: x.me.factoryId, tokenHash: hash(t), kind: "tv", targetId: x.body.unitId ?? x.me.factoryId, label: x.body.label } });
  if (wait) await db.platform.loginTicket.update({ where: { id: wait.id }, data: { usedAt: new Date(), data: { ...(wait.data as object), token: seal(t) } } });
  await x.audit("create", "TvLink", l.id, null, { label: x.body.label });
  return { url: `${config.appUrl}/tv#${t}` };
});
route("post", "/api/tv/:id/revoke", { perm: "settings.write", readonlyOk: true }, async (x) => {
  const r = await db.platform.publicLink.updateMany({ where: { id: x.p.id!, factoryId: x.me.factoryId, kind: "tv", revokedAt: null }, data: { revokedAt: new Date() } });
  if (!r.count) throw notFound();
  await x.audit("revoke_link", "TvLink", x.p.id!);
});

/** আজকের টার্গেট ও অর্জন ধাপ ধরে, আর যেখানে কাজ আটকে আছে */
export async function floor(x: Pick<Ctx, "db">, today: string, unitId: string | null) {
  const lots = await lotBoard(x, { status: { in: ["created", "running", "paused"] }, ...(unitId ? { unitId } : {}) }), ids = unitId ? (await x.db.lot.findMany({ where: { unitId }, select: { id: true } })).map((l) => l.id) : null, mine = ids ? { lotId: { in: ids } } : {};
  const [target, made, steps] = await Promise.all([x.db.assignment.groupBy({ by: ["stepId"], where: { date: today, ...mine }, _sum: { targetM: true } }) as any, x.db.workEntry.groupBy({ by: ["stepId"], where: { date: today, status: { notIn: ["review", "returned", "corrected"] }, ...mine }, _sum: { goodM: true, rejectM: true } }) as any, x.db.step.findMany({ orderBy: { sort: "asc" } })]);
  const pick = (l: any[], id: string, k: string) => Number(l.find((r) => r.stepId === id)?._sum[k] ?? 0);
  return {
    steps: steps.map((s) => ({ name: s.name, targetM: pick(target, s.id, "targetM"), doneM: pick(made, s.id, "goodM"), rejectM: pick(made, s.id, "rejectM"), waitingM: lots.filter((l) => l.at === s.id && l.status !== "created").reduce((t, l) => t + l.waitingM, 0) })).filter((s) => s.targetM || s.doneM || s.waitingM),
    stuck: lots.filter((l) => l.status === "paused" || (l.status === "running" && Date.now() - l.since.getTime() > 86_400_000)).sort((a, b) => a.since.getTime() - b.since.getTime()).slice(0, 8).map((l) => ({ code: l.code, product: l.product, size: l.size, step: l.steps.find((s) => s.stepId === l.at)?.name, waitingM: l.waitingM, since: l.since, paused: l.status === "paused" ? (l.pauseReason ?? "") : null })),
    running: lots.filter((l) => l.status === "running").length,
  };
}
api.post("/api/public/tv", async (c) => {
  const { l, f } = await useLink(c, ["tv"]), today = dhaka(Date.now()).date, unitId = l.targetId === l.factoryId ? null : l.targetId;
  const sub = await db.platform.subscription.findUnique({ where: { factoryId: f.id } }); if (!sub || sub.status === "suspended") throw ended();
  const r = await db.tenant(l.factoryId, async (tx) => ({ unit: unitId ? (await tx.unit.findUnique({ where: { id: unitId } }))?.name : null, ...(await floor({ db: tx }, today, unitId)) }));
  return c.json(JSON.parse(JSON.stringify({ factory: f.name, label: l.label, today, ...r })));
});
