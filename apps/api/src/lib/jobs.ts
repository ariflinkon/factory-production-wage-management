import { addDays, dhaka, formatTaka, bn } from "@k/core";
import { db } from "./db.ts";
import { alert, report } from "./http.ts";
import { notify } from "./notify.ts";
import { erasedAll, logErased, removeRaw } from "./files.ts";
import { platformSetting } from "./platform.ts";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { config } from "./config.ts";

const each = async (fn: (id: string, f: any) => Promise<void>) => { for (const f of await db.platform.factory.findMany({ where: { deletedAt: null } })) { try { await fn(f.id, f); } catch (e) { report(e, "job:" + fn.name); } } };
/** জমা রাখা ব্যালান্স ledger-এর সঙ্গে মেলানো; না মিললে ledger-ই ঠিক */
export async function reconcile(): Promise<{ factoryId: string; wrong: number }[]> {
  const out: { factoryId: string; wrong: number }[] = [];
  await each(async function reconcile(id) {
    const wrong = await db.tenant(id, async (tx) => {
      const bad = await tx.$queryRaw<{ book: string; subjectId: string; sum: bigint }[]>`SELECT l."book", l."subjectId", sum(l."amount")::bigint AS sum FROM "LedgerEntry" l WHERE l."factoryId" = current_factory() GROUP BY 1, 2
        HAVING sum(l."amount") <> COALESCE((SELECT b."amount" FROM "Balance" b WHERE b."factoryId" = current_factory() AND b."book" = l."book" AND b."subjectId" = l."subjectId"), 0)`;
      for (const b of bad) await tx.balance.updateMany({ where: { book: b.book, subjectId: b.subjectId }, data: { amount: b.sum, checkedAt: new Date() } });
      return bad.length;
    }, { timeout: 120_000 });
    if (wrong) { out.push({ factoryId: id, wrong }); alert("balance_mismatch", { factoryId: id, wrong }); }
  });
  return out;
}
/** মালিকের দিনের সামারি, মজুরির শেষ তারিখ ও প্যাকেজের মেয়াদ */
export async function daily() {
  const today = dhaka(Date.now()).date, { floor } = await import("../routes/tv.ts");
  await each(async function daily(id) {
    const sub = await db.platform.subscription.findUnique({ where: { factoryId: id } });
    await db.tenant(id, async (tx) => {
      const x = { db: tx };
      if (await tx.notification.count({ where: { kind: "summary", at: { gte: new Date(today + "T00:00:00+06:00") } } })) return;
      const w = await tx.workEntry.aggregate({ where: { date: today, status: { notIn: ["review", "returned", "corrected"] } }, _sum: { goodM: true, rejectM: true }, _count: true });
      const present = await tx.attendance.count({ where: { date: today, status: { in: ["present", "half"] } } });
      const self = await tx.workEntry.findMany({ where: { date: today, status: "approved", source: { in: ["app", "qr", "grid"] } }, select: { byName: true } });
      const f = await tx.factory.findUniqueOrThrow({ where: { id }, select: { mode: true, modules: true } }), stuck = f.mode === "full" && (f.modules as string[]).includes("production") ? (await floor(x, today, null)).stuck.length : 0;
      if (present || w._count) await notify(x, ["owner"], "summary", "আজকের সামারি", `উপস্থিত ${bn(present)} জন, ভালো পিস ${bn(Number(w._sum.goodM ?? 0) / 1000)}, বাতিল ${bn(Number(w._sum.rejectM ?? 0) / 1000)}। কাজ লিখেছেন: ${[...new Set(self.map((s) => s.byName))].join(", ") || "কেউ না"}।${stuck ? ` আটকে থাকা লট ${bn(stuck)}টি।` : ""}`, "/");
      for (const r of await tx.wageRun.findMany({ where: { status: { in: ["draft", "checked", "approved", "part_paid"] }, payBy: { lte: addDays(today, 2) } } })) await notify(x, ["owner", "accountant"], "wage", "মজুরি দেওয়ার শেষ তারিখ কাছে", `${r.name}: শেষ তারিখ ${bn(r.payBy!.split("-").reverse().join("/"))}`, `/wages/run?id=${r.id}`);
      for (const c of await tx.cheque.findMany({ where: { status: "pending", date: { in: [today, addDays(today, 1)] } } })) await notify(x, ["owner", "accountant"], "cash", "চেকের তারিখ", `${c.bank} ${c.no}: ${formatTaka(Number(c.amount))}`, "/cash");
      if (sub) {
        const left = Math.ceil((sub.endsAt.getTime() - Date.now()) / 86_400_000);
        if ([7, 3, 1, 0].includes(left)) await notify(x, ["owner"], "package", "প্যাকেজের মেয়াদ", left > 0 ? `আর ${bn(left)} দিন বাকি।` : "মেয়াদ আজ শেষ। ৭ দিন পর নতুন লেখা বন্ধ হবে।", "/package");
      }
    });
    // শ্রমিকের সীমা: চলতি মাসে সক্রিয় (হাজিরা বা কাজ আছে)
    if (sub?.workerLimit) {
      const [u] = (await db.platform.$queryRaw<{ factoryId: string; activeWorkers: bigint }[]>`SELECT * FROM factory_usage(${today.slice(0, 7) + "-01"}, ${today}) WHERE "factoryId" = ${id}::uuid`);
      const over = Number(u?.activeWorkers ?? 0) > sub.workerLimit;
      if (over !== !!sub.overLimitSince) await db.platform.subscription.update({ where: { factoryId: id }, data: { overLimitSince: over ? new Date() : null } });
      if (over && !sub.overLimitSince) await db.tenant(id, (tx) => notify({ db: tx }, ["owner"], "package", "শ্রমিকের সীমা পেরিয়েছে", `প্যাকেজে ${bn(sub.workerLimit!)} জন, এ মাসে সক্রিয় ${bn(Number(u!.activeWorkers))} জন। ৭ দিনের মধ্যে প্যাকেজ বাড়ান।`, "/package"));
    }
  });
}
export async function cleanup() {
  const now = new Date(), old = new Date(Date.now() - 90 * 86_400_000);
  await db.platform.rateLimit.deleteMany({ where: { resetAt: { lt: now } } });
  await db.platform.loginTicket.deleteMany({ where: { expiresAt: { lt: now } } });
  await db.platform.session.deleteMany({ where: { expiresAt: { lt: old } } });
  await each(async function drafts(id) { await db.tenant(id, (tx) => tx.aiDraft.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 7 * 86_400_000) } } })); });
  await db.platform.siteEvent.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 400 * 86_400_000) } } });
  for (const f of await db.platform.factory.findMany({ where: { purgeAt: { lt: now } } })) await purge(f.id);
}
async function purge(id: string) {
  await db.platform.$executeRaw`SELECT purge_factory(${id}::uuid)`;
  await rm(join(config.storageDir, id), { recursive: true, force: true });
  await logErased(id, null);
  await db.platform.platformAudit.create({ data: { by: "system", action: "purge_factory", factoryId: id } });
}
/** সিস্টেম ঠিক আছে কি না: সুপার অ্যাডমিনের পাতা ও দিনে একবার সতর্কতা। কোনো কারখানার ভেতরের তথ্য নেই। */
export async function health() {
  const hours = (at?: string) => (at ? Math.floor((Date.now() - Date.parse(at)) / 3_600_000) : null), b = await platformSetting("backup"), r = await platformSetting("restoreTest");
  const stuck = await db.platform.device.count({ where: { status: "active", pendingCount: { gt: 0 }, lastSeenAt: { lt: new Date(Date.now() - 2 * 86_400_000) } } });
  return { backup: { hours: hours(b.at), size: b.size ?? null, remote: !!b.remote, late: !b.at || hours(b.at)! > 26 }, restore: { days: r.at ? Math.floor(hours(r.at)! / 24) : null, ok: r.ok ?? null, late: !r.at || !r.ok || hours(r.at)! > 35 * 24 }, stuckPhones: stuck, errors: !!process.env.SENTRY_DSN };
}
export async function watch() {
  const h = await health();
  if (h.backup.late) alert("backup_late", { hours: h.backup.hours });
  if (h.restore.late) alert("restore_test_late", { days: h.restore.days });
  if (h.stuckPhones) alert("sync_stuck", { phones: h.stuckPhones });
}
/** রাখার মেয়াদ পেরোনো চলে যাওয়া শ্রমিকের ব্যক্তিগত তথ্য; আর restore-এর পর মোছা মানুষ আবার মোছা */
export async function retention() {
  const { erasePerson } = await import("../routes/workers.ts"), { settingsOf } = await import("./setup.ts"), log = await erasedAll();
  // backup-এর পরে পুরো মুছে ফেলা কারখানা ফিরে এলে আবার মোছে
  for (const f of new Set(log.filter((e) => !e.workerId).map((e) => e.factoryId))) if (await db.platform.factory.count({ where: { id: f } })) await purge(f);
  await each(async function retention(id) {
    const ids = await db.tenant(id, async (tx) => {
      const years = (await settingsOf(tx, id)).wage.retentionYears, limit = addDays(dhaka(Date.now()).date, -365 * years);
      const due = await tx.worker.findMany({ where: { status: "left", leaveDate: { lt: limit }, anonymisedAt: null }, select: { id: true } });
      const again = await tx.worker.findMany({ where: { anonymisedAt: null, id: { in: [...(await tx.erasedPerson.findMany()).map((e) => e.workerId), ...log.filter((e) => e.factoryId === id && e.workerId).map((e) => e.workerId!)] } }, select: { id: true } });
      return [...due, ...again].map((w) => w.id);
    });
    for (const w of ids) await db.tenant(id, (tx) => erasePerson({ db: tx, me: { factoryId: id } as any }, w));
  });
}
export { removeRaw };
let last = "";
/** একাধিক প্রসেস চললেও advisory lock-এ একটিই কাজ করে */
export async function tick(now = Date.now()) {
  const h = dhaka(now), hour = new Date(now + 6 * 3_600_000).getUTCHours(), key = h.date + "-" + hour;
  if (last === key) return;
  last = key;
  const jobs: Record<number, (() => Promise<unknown>) | undefined> = { 2: async () => { await reconcile(); await retention(); }, 3: cleanup, 4: config.demo ? async () => (await import("../demo.ts")).seedDemo() : undefined, 9: watch, 20: daily };
  const job = jobs[hour];
  if (!job) return;
  const { count } = await db.platform.loginTicket.createMany({ data: [{ codeHash: "job:" + key, kind: "job", data: {}, expiresAt: new Date(now + 3 * 86_400_000) }], skipDuplicates: true });
  if (count) await job();
}
