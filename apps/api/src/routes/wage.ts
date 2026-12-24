import { z } from "zod";
import { addMonths, canMove, formatTaka, mfsNumber, mulDiv, notesNeeded, roundCash } from "@k/core";
import { bad, conflict, Fail, notFound, route, zDate, zId, zMoney, type Ctx } from "../lib/http.ts";
import { recordLabour } from "../lib/cost.ts";
import { balance, balances, defaultAccount, openPeriod, post } from "../lib/ledger.ts";
import { buildRun, checkPeriod, FINAL } from "../lib/wagerun.ts";
import { settingsOf } from "../lib/setup.ts";
import { open } from "../lib/crypto.ts";
import { notify } from "../lib/notify.ts";
import { dailyWage } from "./workers.ts";
import { correctWork } from "./work.ts";

const zBonus = z.object({ kind: z.enum(["festival", "target", "flat"]), label: z.string().trim().min(1).max(60), amount: zMoney.optional(), pct: z.number().min(0).max(100).optional(), productId: zId.optional(), stepId: zId.optional(), targetM: z.number().int().min(1).optional(), workerIds: z.array(zId).optional() });
const CYCLE: Record<string, string> = { weekly: "সাপ্তাহিক", half: "১৫ দিনের", monthly: "মাসিক" };
route("get", "/api/runs", { perm: "wage.read" }, async (x) => {
  const runs = await x.db.wageRun.findMany({ where: { status: { not: "cancelled" } }, orderBy: [{ to: "desc" }, { createdAt: "desc" }], take: 200 });
  const g = await x.db.wageSlip.groupBy({ by: ["runId"], where: { runId: { in: runs.map((r) => r.id) } }, _sum: { net: true, paid: true }, _count: true }) as any[];
  return runs.map(({ law: _l, options: _o, ...r }) => { const s = g.find((v) => v.runId === r.id); return { ...r, count: s?._count ?? 0, net: Number(s?._sum.net ?? 0), paid: Number(s?._sum.paid ?? 0) }; });
});
route("post", "/api/runs", { perm: "wage.make", body: z.object({ cycle: z.enum(["weekly", "half", "monthly"]), from: zDate, to: zDate, unitId: zId.nullish(), bonus: z.array(zBonus).max(20).default([]) }), timeout: 60_000 }, async (x) => {
  const b = x.body;
  checkPeriod(b.cycle, b.from, b.to);
  if (b.to > x.today) throw bad("মেয়াদ এখনো শেষ হয়নি। আজ বা তার আগের তারিখ দিন।", "The period has not ended yet.");
  await x.db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${x.me.factoryId}, 2)) IS NULL AS ok`;
  const clash = await x.db.wageRun.findFirst({ where: { status: { not: "cancelled" }, cycle: b.cycle, from: { lte: b.to }, to: { gte: b.from }, ...(b.unitId ? { OR: [{ unitId: b.unitId }, { unitId: null }] } : {}) } });
  if (clash) throw conflict(`এই তারিখের হিসাব আগেই আছে: ${clash.name}। সেটি খুলুন।`, `A run already covers these dates: ${clash.name}.`, "RUN_EXISTS", { id: clash.id });
  const { law } = await settingsOf(x.db, x.me.factoryId, b.to);
  if (b.bonus.some((v) => v.kind === "festival")) {
    const n = (await x.db.wageRun.findMany({ where: { status: { not: "cancelled" }, to: { gte: b.to.slice(0, 4) + "-01-01" } } })).filter((r) => (r.bonus as any[]).some((v) => v.kind === "festival")).length;
    if (n >= law.festivalBonusCount) await notify(x, ["owner"], "wage", "উৎসব বোনাস", `এ বছর ${n}টি উৎসব বোনাস আগেই দেওয়া হয়েছে।`);
  }
  const run = await x.db.wageRun.create({ data: { name: `${CYCLE[b.cycle]} ${b.from} – ${b.to}`, cycle: b.cycle, from: b.from, to: b.to, unitId: b.unitId, bonus: b.bonus, madeBy: x.me.memberId } as any });
  const r = await buildRun(x, run.id);
  await x.audit("create", "WageRun", run.id, null, { ...b, ...r });
  return { id: run.id, ...r };
});
async function getRun(x: Ctx, id = x.p.id!) { const r = await x.db.wageRun.findUnique({ where: { id } }); if (!r) throw notFound(); return r; }
route("get", "/api/runs/:id", { perm: "wage.read" }, async (x) => {
  const run = await getRun(x);
  const slips = await x.db.wageSlip.findMany({ where: { runId: run.id } });
  const waiting = await x.db.workEntry.count({ where: { runId: null, status: "approved", date: { lte: run.to }, rateMissing: false, kind: { not: "none" } } });
  const missing = await x.db.workEntry.count({ where: { rateMissing: true, date: { lte: run.to }, status: { notIn: ["returned", "corrected"] } } });
  const pending = await x.db.workEntry.count({ where: { status: { in: ["submitted", "review"] }, date: { lte: run.to } } });
  const odd = (s: { warnings: unknown }) => (s.warnings as string[]).length;
  slips.sort((a, b) => odd(b) - odd(a) || String((a.worker as any).code).localeCompare(String((b.worker as any).code)));
  return { run, slips, waiting: run.status === "draft" ? waiting : 0, missing, pending };
});
route("post", "/api/runs/:id/rebuild", { perm: "wage.make", body: z.object({ bonus: z.array(zBonus).max(20).optional() }), timeout: 60_000 }, async (x) => {
  if (x.body.bonus) await x.db.wageRun.update({ where: { id: (await getRun(x)).id }, data: { bonus: x.body.bonus as any } });
  return buildRun(x, x.p.id!);
});
const NEED: Record<string, any> = { checked: "wage.check", approved: "wage.approve", draft: "wage.check", cancelled: "wage.make" };
route("post", "/api/runs/:id/move", { perm: "wage.read", body: z.object({ to: z.enum(["checked", "approved", "draft", "cancelled"]), reason: z.string().trim().max(300).optional() }), timeout: 60_000 }, async (x) => {
  await x.db.$queryRaw`SELECT 1 FROM "WageRun" WHERE "id" = ${x.p.id!}::uuid AND "factoryId" = current_factory() FOR UPDATE`;
  const run = await getRun(x), to = x.body.to;
  x.need(NEED[to]);
  if (!canMove("wage", run.status, to)) throw conflict("এই অবস্থা থেকে ওখানে নেওয়া যায় না। পেজ নতুন করে দেখুন।", "That change is not allowed from here.", "BAD_STATE");
  if ((to === "checked" || to === "approved") && !(await x.db.wageSlip.count({ where: { runId: run.id } }))) throw bad("এই মেয়াদে কারও মজুরি নেই। হিসাবটি বাতিল করে ঠিক মেয়াদ বেছে নিন।", "No one has wages in this period. Cancel this run and pick the right period.");
  if (to === "draft" && !x.body.reason) throw bad("কেন ফেরত দিচ্ছেন লিখুন।", "Say why it goes back.");
  if (to === "cancelled") {
    await x.db.workEntry.updateMany({ where: { runId: run.id, status: "in_wage" }, data: { status: "approved", runId: null } });
    await x.db.idleTime.updateMany({ where: { runId: run.id }, data: { runId: null } });
    await x.db.attendance.updateMany({ where: { runId: run.id }, data: { runId: null } });
    await x.db.wageRun.update({ where: { id: run.id }, data: { lateLots: [] } });
  }
  if (to === "approved") await finalise(x, run);
  await x.db.wageRun.update({ where: { id: run.id }, data: { status: to, returnReason: x.body.reason ?? null, ...(to === "checked" ? { checkedBy: x.me.memberId } : {}), ...(to === "approved" ? { approvedBy: x.me.memberId, approvedAt: new Date() } : {}) } });
  await x.audit(to, "WageRun", run.id, { status: run.status }, { status: to, reason: x.body.reason }, to === "approved" && run.madeBy === x.me.memberId);
  if (to === "checked") await notify(x, ["owner"], "wage", "মজুরি অনুমোদন দরকার", run.name, `/wages/run?id=${run.id}`);
  if (to === "draft") await notify(x, ["accountant", "manager"], "wage", "মজুরি ফেরত এসেছে", `${run.name}: ${x.body.reason}`, `/wages/run?id=${run.id}`);
});
/** চূড়ান্ত: ledger-এ লেখা, কাজ লক। খসড়ার পর ব্যালান্স বদলালে পুরোনো অঙ্ক চূড়ান্ত হয় না। */
async function finalise(x: Ctx, run: Awaited<ReturnType<typeof getRun>>) {
  const slips = await x.db.wageSlip.findMany({ where: { runId: run.id } });
  const uses = ((run.options as any).cutUses ?? []) as { cutId: string; runId: string; amount: number }[];
  const [wage, loans] = [await balances(x.db, "wage"), await balances(x.db, "advance")];
  const cuts = new Map((await x.db.wageCut.findMany({ where: { id: { in: uses.map((u) => u.cutId) } } })).map((c) => [c.id, c]));
  if (slips.some((s) => (wage.get(s.workerId) ?? 0) !== Number(s.prior) || (s.loans as any[]).some((l) => (loans.get(l.id) ?? 0) - l.amount !== l.balanceAfter)) || uses.some((u) => Number(cuts.get(u.cutId)?.left ?? 0) < u.amount))
    throw conflict("খসড়ার পরে অগ্রিম বা বাকি বদলেছে। খসড়ায় ফেরত দিয়ে আবার হিসাব করুন।", "Advances or dues changed after the draft. Send it back and recalculate.", "STALE");
  await openPeriod(x, run.to); await recordLabour(x, run, slips);
  const r = { date: run.to, refType: "WageSlip", runId: run.id };
  await post(x.db, x.me.memberId, slips.flatMap((s) => [
    { ...r, refId: s.id, book: "wage" as const, subjectId: s.workerId, amount: Number(s.gross) - Number(s.cuts), kind: "slip", note: run.name },
    { ...r, refId: s.id, book: "wage" as const, subjectId: s.workerId, amount: -Number(s.loanCut), kind: "instalment" },
    ...(s.loans as any[]).map((l) => ({ ...r, refId: s.id, book: "advance" as const, subjectId: l.id, amount: -l.amount, kind: "instalment" })),
    ...(s.lines as any[]).filter((l) => l.kind === "pf").map((l) => ({ ...r, refId: s.id, book: "pf" as const, subjectId: s.workerId, amount: l.amount * 2, kind: "pf" })),
  ]));
  for (const u of uses) { await x.db.wageCut.update({ where: { id: u.cutId }, data: { left: { decrement: u.amount } } }); await x.db.wageCutUse.create({ data: u as any }); }
  await x.db.workEntry.updateMany({ where: { runId: run.id, status: "in_wage" }, data: { status: "locked" } });
}

/** ---------- পরিশোধ ---------- */
route("post", "/api/runs/:id/pay", { perm: "wage.pay", body: z.object({ date: zDate, method: z.enum(["cash", "bkash", "nagad", "rocket", "bank"]), accountId: zId.nullish(), items: z.array(z.object({ slipId: zId, amount: zMoney.min(1) })).min(1, "কাকে টাকা দেবেন বাছুন।").max(500), batchId: zId.optional() }), timeout: 60_000 }, async (x) => {
  await x.db.$queryRaw`SELECT 1 FROM "WageRun" WHERE "id" = ${x.p.id!}::uuid AND "factoryId" = current_factory() FOR UPDATE`;
  const run = await getRun(x);
  if (!["approved", "part_paid"].includes(run.status)) throw conflict("আগে মালিকের অনুমোদন লাগবে।", "The owner must approve first.", "BAD_STATE");
  await openPeriod(x, x.body.date);
  if (x.body.batchId && (await x.db.wagePayment.count({ where: { batchId: x.body.batchId } }))) return { again: true };
  const { wage } = await settingsOf(x.db, x.me.factoryId);
  const accountId = x.body.accountId ?? (await defaultAccount(x.db));
  const slips = new Map((await x.db.wageSlip.findMany({ where: { runId: run.id } })).map((s) => [s.id, s]));
  let sum = 0;
  for (const i of x.body.items) {
    const s = slips.get(i.slipId);
    if (!s) throw notFound();
    if (Number(s.paid) + i.amount > Number(s.net)) throw bad(`${(s.worker as any).name}: বাকি ${formatTaka(Number(s.net) - Number(s.paid))}, এর বেশি দেওয়া যাবে না।`, "More than what is left to pay.");
    const charge = x.body.method === "cash" ? 0 : mulDiv(i.amount, wage.mfsChargeBp, 10_000);
    const p = await x.db.wagePayment.create({ data: { runId: run.id, slipId: s.id, workerId: s.workerId, date: x.body.date, amount: i.amount, charge, method: x.body.method, accountId, batchId: x.body.batchId, status: x.body.method === "cash" ? "paid" : "sent", by: x.me.memberId } as any });
    const r = { date: x.body.date, refType: "WagePayment", refId: p.id, runId: run.id };
    await post(x.db, x.me.memberId, [{ ...r, book: "wage", subjectId: s.workerId, amount: -i.amount, kind: "payment" }, { ...r, book: "cash", subjectId: accountId, amount: -i.amount, kind: "wage", note: (s.worker as any).name }, ...(wage.mfsChargeBy === "factory" ? [{ ...r, book: "cash" as const, subjectId: accountId, amount: -charge, kind: "charge" }] : [])]);
    await x.db.wageSlip.update({ where: { id: s.id }, data: { paid: { increment: i.amount } } });
    sum += i.amount;
  }
  await afterPay(x, run.id);
  await x.audit("pay", "WageRun", run.id, null, { method: x.body.method, count: x.body.items.length, sum });
  return { sum };
});
async function afterPay(x: Ctx, id: string) {
  const s = await x.db.wageSlip.aggregate({ where: { runId: id }, _sum: { net: true, paid: true } });
  const [net, paid] = [Number(s._sum.net ?? 0), Number(s._sum.paid ?? 0)];
  await x.db.wageRun.update({ where: { id }, data: { status: paid >= net ? "paid" : paid > 0 ? "part_paid" : "approved" } });
}
/** সব দেওয়া শেষ, বা বাকিটা পরের মেয়াদে: এই মেয়াদ বন্ধ। বাকি টাকা ledger-এই থাকে, তাই নিজে থেকে "আগের পাওনা" হয়। */
route("post", "/api/runs/:id/lock", { perm: "wage.approve" }, async (x) => {
  const run = await getRun(x);
  if (!canMove("wage", run.status, "locked")) throw conflict("আগে টাকা পরিশোধ লিখুন।", "Record payments first.", "BAD_STATE");
  await x.db.wageRun.update({ where: { id: run.id }, data: { status: "locked" } });
  await x.audit("lock", "WageRun", run.id);
});
route("get", "/api/runs/:id/payments", { perm: "wage.read" }, (x) => x.db.wagePayment.findMany({ where: { runId: x.p.id! }, orderBy: { createdAt: "desc" } }));
/** পাঠানোর পর ব্যর্থ: টাকা ফেরত, শ্রমিকের পাওনা আবার বাকি */
route("post", "/api/payments/:id/failed", { perm: "wage.pay", body: z.object({ reason: z.string().trim().min(2, "কারণ লিখুন।").max(200) }) }, async (x) => {
  const p = await x.db.wagePayment.findUnique({ where: { id: x.p.id! } });
  if (!p || p.status !== "sent") throw notFound();
  const old = await x.db.ledgerEntry.findMany({ where: { refId: p.id, correctsId: null } });
  await post(x.db, x.me.memberId, old.map((o) => ({ book: o.book as any, subjectId: o.subjectId, date: x.today, amount: -Number(o.amount), kind: "failed", refType: "WagePayment", refId: p.id, correctsId: o.id, runId: o.runId ?? undefined, note: x.body.reason })));
  await x.db.wagePayment.update({ where: { id: p.id }, data: { status: "failed", failReason: x.body.reason } });
  if (p.slipId) { await x.db.wageSlip.update({ where: { id: p.slipId }, data: { paid: { decrement: p.amount } } }); if ((await getRun(x, p.runId!)).status !== "locked") await afterPay(x, p.runId!); }
  await x.audit("payment_failed", "WagePayment", p.id, null, x.body);
});
route("post", "/api/payments/confirm", { perm: "wage.pay", body: z.object({ ids: z.array(zId).max(500) }) }, async (x) => { await x.db.wagePayment.updateMany({ where: { id: { in: x.body.ids }, status: "sent" }, data: { status: "paid" } }); });
/** কাকে কোন নম্বরে কত: নম্বরের গঠন ভুল হলে তালিকায় না দিয়ে আলাদা দেখানো হয় */
export async function payList(x: Ctx, runId: string, method: string) {
  const slips = (await x.db.wageSlip.findMany({ where: { runId } })).filter((s) => Number(s.net) > Number(s.paid));
  const ws = new Map((await x.db.worker.findMany({ where: { id: { in: slips.map((s) => s.workerId) } } })).map((w) => [w.id, w]));
  const ok: any[] = [], wrong: any[] = [];
  const { wage } = await settingsOf(x.db, x.me.factoryId);
  for (const s of slips) {
    const w = ws.get(s.workerId)!;
    if (w.payMethod !== method) continue;
    const left = Number(s.net) - Number(s.paid), raw = open(w.payNumberEnc), no = method === "bank" ? raw : raw && mfsNumber(method, raw);
    const amount = method === "cash" ? roundCash(left, wage.cashRound) : left, charge = method === "cash" ? 0 : mulDiv(amount, wage.mfsChargeBp, 10_000);
    const row = { slipId: s.id, code: w.code, name: w.name, number: no, amount, send: wage.mfsChargeBy === "worker" ? amount - charge : amount, left };
    if (method !== "cash" && !no) wrong.push(row); else if (amount > 0) ok.push(row);
  }
  return { ok, wrong, total: ok.reduce((s, r) => s + r.amount, 0) };
}
route("get", "/api/runs/:id/pay-list", { perm: "wage.pay", q: z.object({ method: z.string() }) }, async (x) => { const l = await payList(x, x.p.id!, x.q.method); return { ...l, notes: x.q.method === "cash" ? notesNeeded(l.ok.map((r) => r.amount)) : [] }; });

route("get", "/api/accounts", { perm: ["cash.read", "wage.pay"] }, (x) => x.db.account.findMany({ where: { active: true }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, kind: true } }));

/** ---------- অগ্রিম ও ঋণ ---------- */
async function wageLimit(x: Ctx, workerId: string) {
  const { law } = await settingsOf(x.db, x.me.factoryId);
  const monthly = (await dailyWage(x, workerId)) * 30;
  return { limit: monthly * law.advanceMaxMonths, months: law.instalmentMonths };
}
route("get", "/api/loans", { perm: "advance.request", q: z.object({ status: z.string().optional() }) }, async (x) => {
  const team = x.scope("advance.request") === "team";
  const list = await x.db.loan.findMany({ where: { ...(x.q.status ? { status: x.q.status } : {}), ...(team ? { askedBy: x.me.memberId } : {}) }, orderBy: { createdAt: "desc" }, take: 1000 });
  const names = new Map((await x.db.worker.findMany({ where: { id: { in: list.map((l) => l.workerId) } }, select: { id: true, name: true, code: true } })).map((w) => [w.id, w]));
  const left = x.can("advance.read") ? await balances(x.db, "advance", list.map((l) => l.id)) : null;
  return list.map((l) => ({ ...l, worker: names.get(l.workerId), ...(left ? { left: left.get(l.id) ?? 0 } : {}) }));
});
route("post", "/api/loans", { perm: "advance.request", body: z.object({ id: zId, workerId: zId, kind: z.enum(["advance", "loan"]).default("advance"), date: zDate, amount: zMoney.min(100, "টাকার অঙ্ক লিখুন।"), instalment: zMoney.optional(), reason: z.string().max(300).optional(), accountId: zId.nullish(), confirm: z.boolean().default(false) }) }, async (x) => {
  const b = x.body;
  if (await x.db.loan.count({ where: { id: b.id } })) return { id: b.id, again: true };
  const w = await x.db.worker.findUnique({ where: { id: b.workerId } });
  if (!w || w.status !== "active") throw notFound();
  if (x.scope("advance.request") === "team" && !x.me.teamIds.includes(w.teamId ?? "")) throw new Fail(403, "NOT_YOUR_TEAM", "এই শ্রমিক আপনার দলের নয়।", "This worker is not in your team.");
  const { limit, months } = await wageLimit(x, w.id);
  const loans = await x.db.loan.findMany({ where: { workerId: w.id, status: "active" } }), have = [...(await balances(x.db, "advance", loans.map((l) => l.id))).values()].reduce((a, c) => a + c, 0);
  const over = limit > 0 && have + b.amount > limit;
  const { wage } = await settingsOf(x.db, x.me.factoryId);
  const now = x.can("advance.approve") || (x.can("advance.limited") && b.amount <= wage.managerAdvanceLimit && !over);
  if (over && x.can("advance.approve") && !b.confirm) throw new Fail(409, "CONFIRM", `আগের বাকি ${formatTaka(have)}। এটি দিলে আইনের সীমা (২ মাসের মজুরি, ${formatTaka(limit)}) পার হবে।`, "This passes the legal limit of two months' wages.", { confirm: ["over_limit"] });
  const instalment = b.instalment || b.amount;
  const l = await x.db.loan.create({ data: { id: b.id, workerId: w.id, kind: b.kind, date: b.date, amount: b.amount, instalment, reason: b.reason, status: "asked", askedBy: x.me.memberId, overLimit: over || Math.ceil(b.amount / instalment) > months * 4, accountId: b.accountId } as any });
  await x.audit("ask", "Loan", l.id, null, { workerId: w.id, amount: b.amount });
  if (now) await giveLoan(x, l.id, x.can("advance.approve"));
  else await notify(x, ["owner"], "advance", "অগ্রিম অনুমোদন দরকার", `${w.name}: ${formatTaka(b.amount)}`, "/advances");
  return { id: l.id, status: now ? "active" : "asked" };
});
async function giveLoan(x: Ctx, id: string, self = false) {
  await x.db.$queryRaw`SELECT 1 FROM "Loan" WHERE "id" = ${id}::uuid AND "factoryId" = current_factory() FOR UPDATE`;
  const l = await x.db.loan.findUnique({ where: { id } });
  if (!l || l.status !== "asked") throw notFound();
  await openPeriod(x, l.date);
  const accountId = l.accountId ?? (await defaultAccount(x.db)), r = { date: l.date, refType: "Loan", refId: l.id };
  await post(x.db, x.me.memberId, [{ ...r, book: "advance", subjectId: l.id, amount: Number(l.amount), kind: "given" }, { ...r, book: "cash", subjectId: accountId, amount: -Number(l.amount), kind: "advance" }]);
  await x.db.loan.update({ where: { id }, data: { status: "active", approvedBy: x.me.memberId, accountId } });
  await x.audit("approve", "Loan", id, null, { amount: l.amount }, self && l.askedBy === x.me.memberId);
  if (Number(l.amount) >= 500_000) await notify(x, ["owner"], "big_advance", "বড় অগ্রিম দেওয়া হয়েছে", formatTaka(Number(l.amount)), "/advances");
}
route("post", "/api/loans/:id/decide", { perm: "advance.approve", body: z.object({ ok: z.boolean() }) }, async (x) => {
  if (x.body.ok) return giveLoan(x, x.p.id!);
  const r = await x.db.loan.updateMany({ where: { id: x.p.id!, status: "asked" }, data: { status: "refused", approvedBy: x.me.memberId } });
  if (!r.count) throw notFound();
  await x.audit("refuse", "Loan", x.p.id!);
});
route("post", "/api/loans/:id/change", { perm: "advance.approve", body: z.object({ instalment: zMoney.min(1).optional(), pauseFrom: zDate.nullish(), pauseTo: zDate.nullish() }) }, async (x) => {
  const l = await x.db.loan.findUnique({ where: { id: x.p.id! } });
  if (!l) throw notFound();
  await x.db.loan.update({ where: { id: l.id }, data: { ...(x.body.instalment ? { instalment: x.body.instalment } : {}), ...(x.body.pauseFrom !== undefined ? { pausedRunFrom: x.body.pauseFrom, pausedRunTo: x.body.pauseTo ?? x.body.pauseFrom } : {}) } });
  await x.audit("update", "Loan", l.id, { instalment: l.instalment, pausedRunFrom: l.pausedRunFrom }, x.body);
});
/** শ্রমিক নগদে ফেরত দিলে, বা ভুল অগ্রিম ফেরাতে */
route("post", "/api/loans/:id/repay", { perm: "wage.pay", body: z.object({ id: zId, date: zDate, amount: zMoney.min(1), accountId: zId.nullish() }) }, async (x) => {
  const left = await balance(x.db, "advance", x.p.id!);
  if (await x.db.ledgerEntry.count({ where: { refId: x.body.id } })) return { again: true };
  if (x.body.amount > left) throw bad(`বাকি আছে ${formatTaka(left)}।`, "More than what is left.");
  await openPeriod(x, x.body.date);
  const r = { date: x.body.date, refType: "LoanRepay", refId: x.body.id };
  await post(x.db, x.me.memberId, [{ ...r, book: "advance", subjectId: x.p.id!, amount: -x.body.amount, kind: "repaid" }, { ...r, book: "cash", subjectId: x.body.accountId ?? (await defaultAccount(x.db)), amount: x.body.amount, kind: "advance_back" }]);
  await x.audit("repay", "Loan", x.p.id!, null, x.body);
});

/** ---------- কর্তন ও হাতে যোগ ---------- */
const LEGAL = ["fine", "damage", "housing", "service", "tax", "coop", "union"];
route("get", "/api/cuts", { perm: "wage.read" }, async (x) => x.db.wageCut.findMany({ orderBy: { createdAt: "desc" }, take: 500 }));
route("post", "/api/cuts", { perm: "wage.make", body: z.object({ workerId: zId, date: zDate, kind: z.enum(["fine", "damage", "housing", "service", "tax", "coop", "union", "late", "uniform", "tool", "other"]), label: z.string().trim().min(1).max(80), amount: zMoney.min(1, "টাকার অঙ্ক লিখুন।"), reason: z.string().max(400).optional(), statement: z.string().max(800).optional(), confirm: z.boolean().default(false) }) }, async (x) => {
  const b = x.body, w = await x.db.worker.findUnique({ where: { id: b.workerId } });
  if (!w) throw notFound();
  if (b.kind === "damage" && (!b.reason?.trim() || !b.statement?.trim())) throw bad("ক্ষতির টাকা কাটতে কারণ ও শ্রমিকের বক্তব্য দুটোই লিখতে হবে।", "A damage cut needs the reason and the worker's statement.");
  const illegal = !LEGAL.includes(b.kind);
  if (illegal && !b.confirm) throw new Fail(409, "CONFIRM", "শ্রম আইনের ধারা ১২৫-এ এই কর্তনের অনুমতি নেই। তবু রাখলে মালিকের আলাদা অনুমোদন লাগবে।", "Section 125 of the labour law does not allow this cut.", { confirm: ["illegal"] });
  const own = x.can("wage.approve");
  const c = await x.db.wageCut.create({ data: { workerId: w.id, date: b.date, kind: LEGAL.includes(b.kind) && ["fine", "damage"].includes(b.kind) ? b.kind : "other_cut", label: b.label, amount: b.amount, left: b.amount, reason: b.reason, statement: b.statement, illegal, status: own ? "approved" : "waiting", approvedBy: own ? x.me.memberId : null } as any });
  await x.audit("create", "WageCut", c.id, null, b, own);
  if (!own) await notify(x, ["owner"], "wage", "কর্তন অনুমোদন দরকার", `${w.name}: ${b.label} ${formatTaka(b.amount)}`, "/wages");
  return c;
});
route("post", "/api/cuts/:id/decide", { perm: "wage.approve", body: z.object({ ok: z.boolean() }) }, async (x) => {
  const r = await x.db.wageCut.updateMany({ where: { id: x.p.id!, status: "waiting" }, data: { status: x.body.ok ? "approved" : "refused", approvedBy: x.me.memberId } });
  if (!r.count) throw notFound();
  await x.audit(x.body.ok ? "approve" : "refuse", "WageCut", x.p.id!);
});
/** চূড়ান্ত হিসাবের পরে হাতে যোগ বা বিয়োগ: ledger-এ আলাদা লাইন, পরের মজুরিতে "আগের পাওনা"-য় মেলে */
route("post", "/api/workers/:id/adjust", { perm: "wage.approve", body: z.object({ id: zId, date: zDate, amount: z.number().int(), reason: z.string().trim().min(2, "কারণ লিখুন।").max(300) }) }, async (x) => {
  if (await x.db.ledgerEntry.count({ where: { refId: x.body.id } })) return { again: true };
  if (!(await x.db.worker.count({ where: { id: x.p.id! } }))) throw notFound();
  await openPeriod(x, x.body.date);
  await post(x.db, x.me.memberId, [{ book: "wage", subjectId: x.p.id!, date: x.body.date, amount: x.body.amount, kind: "adjust", refType: "Adjust", refId: x.body.id, note: x.body.reason }]);
  await x.audit("adjust", "Worker", x.p.id!, null, x.body);
});

/** ---------- "হিসাবে ভুল আছে" ---------- */
route("get", "/api/disputes", { perm: "work.review" }, async (x) => {
  const list = await x.db.dispute.findMany({ orderBy: [{ status: "desc" }, { createdAt: "desc" }], take: 300 });
  const names = new Map((await x.db.worker.findMany({ where: { id: { in: list.map((l) => l.workerId) } }, select: { id: true, name: true, code: true } })).map((w) => [w.id, w]));
  return list.map((d) => ({ ...d, worker: names.get(d.workerId) }));
});
route("post", "/api/disputes/:id/answer", { perm: "work.review", body: z.object({ answer: z.string().trim().min(2, "উত্তর লিখুন।").max(500), entryId: zId.optional(), correct: z.object({ id: zId, goodM: z.number().int().min(0), rejectM: z.number().int().min(0).default(0), repairM: z.number().int().min(0).default(0) }).optional() }) }, async (x) => {
  const d = await x.db.dispute.findUnique({ where: { id: x.p.id! } });
  if (!d || d.status !== "open") throw notFound();
  const c = x.body.correct && x.body.entryId ? await correctWork(x, x.body.entryId, { ...x.body.correct, reason: "শ্রমিকের অভিযোগ" }) : null;
  await x.db.dispute.update({ where: { id: d.id }, data: { status: "done", answer: x.body.answer, answeredBy: x.me.memberId, correctionId: c?.id } });
  await x.audit("answer", "Dispute", d.id, null, { answer: x.body.answer, corrected: !!c });
});
/** আগামী মেয়াদে মজুরির জন্য কত টাকা লাগবে (এখন পর্যন্ত কাজ থেকে) */
export async function wageForecast(x: Ctx) {
  const from = addMonths(x.today, -1);
  const runs = await x.db.wageRun.findMany({ where: { status: { in: FINAL }, to: { gte: from } }, select: { total: true, cycle: true, to: true } });
  const by = Map.groupBy(runs, (r) => r.cycle);
  return [...by].map(([cycle, rs]) => ({ cycle, average: Math.round(rs.reduce((s, r) => s + Number(r.total), 0) / rs.length) }));
}
