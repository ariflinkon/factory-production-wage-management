import { randomUUID } from "node:crypto";
import { z } from "zod";
import { formatTaka } from "@k/core";
import { bad, conflict, Fail, notFound, route, zDate, zId, zMoney, type Ctx } from "../lib/http.ts";
import { balances, defaultAccount, openPeriod, post } from "../lib/ledger.ts";
import { partyMoney, spend, undoLedger } from "../lib/money.ts";

const past = async (x: Ctx, date: string) => { if (date > x.today) throw bad("সামনের তারিখ দেওয়া যায় না।", "The date is in the future."); await openPeriod(x, date); };
const amount = zMoney.min(1, "টাকার অঙ্ক লিখুন।"), note = z.string().trim().max(200).nullish();
const account = async (x: Ctx, id: string | null | undefined) => { const a = await x.db.account.findUnique({ where: { id: id ?? (await defaultAccount(x.db)) } }); if (!a) throw notFound(); return a; };
const upto = async (x: Ctx, accountId: string, date: string) => Number((await x.db.ledgerEntry.aggregate({ where: { book: "cash", subjectId: accountId, date: { lte: date } }, _sum: { amount: true } }))._sum.amount ?? 0);

/** ---------- হিসাব: নগদ, ব্যাংক, MFS ---------- */
route("get", "/api/cash", { perm: "cash.read", q: z.object({ from: zDate, to: zDate, accountId: zId.optional() }) }, async (x) => {
  const accounts = await x.db.account.findMany({ orderBy: { createdAt: "asc" } }), bal = await balances(x.db, "cash"), { from, to, accountId } = x.q, where = { book: "cash", ...(accountId ? { subjectId: accountId } : {}) };
  const before = Number((await x.db.ledgerEntry.aggregate({ where: { ...where, date: { lt: from } }, _sum: { amount: true } }))._sum.amount ?? 0), rows = await x.db.ledgerEntry.findMany({ where: { ...where, date: { gte: from, lte: to } }, orderBy: [{ date: "asc" }, { createdAt: "asc" }], take: 3000 }), name = new Map(accounts.map((a) => [a.id, a.name]));
  let run = before; const list = rows.map((r) => ({ id: r.id, date: r.date, kind: r.kind, account: name.get(r.subjectId), amount: Number(r.amount), balance: (run += Number(r.amount)), note: r.note, corrects: !!r.correctsId, refType: r.refType, refId: r.refId }));
  // ভুল লেখা ও তার উল্টো লেখা, আর নিজের দুই হিসাবের মধ্যে সরানো টাকা আয়-ব্যয় নয়
  const real = list.filter((r) => r.kind !== "transfer"), sum = (s: number) => real.filter((r) => Math.sign(r.amount) === s).reduce((t, r) => t + r.amount, 0);
  return { accounts: accounts.map((a) => ({ ...a, balance: bal.get(a.id) ?? 0 })), total: accounts.reduce((s, a) => s + (bal.get(a.id) ?? 0), 0), opening: before, closing: run, in: sum(1), out: -sum(-1), rows: list.reverse(), counts: await x.db.cashCount.findMany({ where: { date: { gte: from, lte: to } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 60 }) };
});
route("post", "/api/accounts", { perm: "cash.write", feature: "costing", body: z.object({ name: z.string().trim().min(1, "হিসাবের নাম লিখুন।").max(60), kind: z.enum(["cash", "bank", "mfs"]), number: z.string().trim().max(40).nullish(), opening: z.number().int().min(-1e12).max(1e12).default(0), date: zDate }) }, async (x) => {
  const { opening, date, ...b } = x.body; await past(x, date); const a = await x.db.account.create({ data: b as any }); await post(x.db, x.me.memberId, [{ book: "cash", subjectId: a.id, date, amount: opening, kind: "opening", refType: "Account", refId: a.id }]); await x.audit("create", "Account", a.id, null, { name: b.name, kind: b.kind, opening }); return { id: a.id };
});
route("put", "/api/accounts/:id", { perm: "cash.write", body: z.object({ name: z.string().trim().min(1).max(60).optional(), number: z.string().trim().max(40).nullish(), active: z.boolean().optional() }) }, async (x) => {
  const a = await account(x, x.p.id!); if (x.body.active === false) { if (((await balances(x.db, "cash", [a.id])).get(a.id) ?? 0) !== 0) throw conflict("এই হিসাবে টাকা আছে। আগে অন্য হিসাবে সরান।", "Move the money out first."); if ((await defaultAccount(x.db)) === a.id) throw conflict("অন্তত একটি নগদ হিসাব চালু থাকতে হবে।", "Keep one cash account."); }
  await x.db.account.update({ where: { id: a.id }, data: x.body }); await x.audit("update", "Account", a.id, { name: a.name, active: a.active }, { name: x.body.name, active: x.body.active });
});
/** হিসাব শুরুর টাকা একবার বসে; পরে ভুল হলে নতুন অঙ্ক দিলে পার্থক্য লেখা হয় */
route("post", "/api/accounts/:id/opening", { perm: "cash.write", feature: "costing", body: z.object({ amount: z.number().int().min(-1e12).max(1e12), date: zDate }) }, async (x) => {
  const a = await account(x, x.p.id!); await past(x, x.body.date); const old = Number((await x.db.ledgerEntry.aggregate({ where: { book: "cash", subjectId: a.id, kind: "opening" }, _sum: { amount: true } }))._sum.amount ?? 0);
  await post(x.db, x.me.memberId, [{ book: "cash", subjectId: a.id, date: x.body.date, amount: x.body.amount - old, kind: "opening", refType: "Account", refId: a.id }]); await x.audit("opening", "Account", a.id, { amount: old }, x.body);
});
route("post", "/api/cash/transfer", { perm: "cash.write", feature: "costing", body: z.object({ from: zId, to: zId, amount, charge: zMoney.default(0), date: zDate, note }) }, async (x) => {
  const b = x.body; if (b.from === b.to) throw bad("দুটি আলাদা হিসাব বাছুন।", "Choose two different accounts."); await past(x, b.date); const [f, to] = [await account(x, b.from), await account(x, b.to)], r = { date: b.date, kind: "transfer", refType: "Transfer", refId: randomUUID() };
  await post(x.db, x.me.memberId, [{ ...r, book: "cash", subjectId: f.id, amount: -b.amount, note: b.note ?? `${to.name}-এ` }, { ...r, book: "cash", subjectId: to.id, amount: b.amount, note: b.note ?? `${f.name} থেকে` }]);
  if (b.charge) await spend(x, { date: b.date, category: "charge", amount: b.charge, accountId: f.id, note: b.note }); await x.audit("transfer", "Account", f.id, null, b);
});
/** মালিকের উত্তোলন খরচ নয়, তাই লাভে ধরা হয় না */
route("post", "/api/cash/owner", { perm: "cash.write", feature: "costing", body: z.object({ dir: z.enum(["in", "out"]), amount, accountId: zId.nullish(), date: zDate, note }) }, async (x) => {
  const b = x.body; await past(x, b.date); const a = await account(x, b.accountId), id = randomUUID(); await post(x.db, x.me.memberId, [{ book: "cash", subjectId: a.id, date: b.date, amount: b.dir === "in" ? b.amount : -b.amount, kind: b.dir === "in" ? "capital" : "drawing", refType: "Owner", refId: id, note: b.note }]); await x.audit(b.dir === "in" ? "capital" : "drawing", "Account", a.id, null, b);
});

/** ---------- খরচ ---------- */
route("get", "/api/expenses", { perm: "cash.read", q: z.object({ from: zDate, to: zDate }) }, async (x) => {
  const rows = await x.db.expense.findMany({ where: { date: { gte: x.q.from, lte: x.q.to } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 1000 }), a = new Map((await x.db.account.findMany()).map((v) => [v.id, v.name])), p = new Map((await x.db.party.findMany({ select: { id: true, name: true } })).map((v) => [v.id, v.name])), l = new Map((await x.db.lot.findMany({ where: { id: { in: rows.map((r) => r.lotId).filter(Boolean) as string[] } }, select: { id: true, code: true } })).map((v) => [v.id, v.code]));
  const live = rows.filter((r) => !r.reversedAt); return { rows: rows.map((r) => ({ ...r, account: r.accountId ? a.get(r.accountId) : null, party: r.partyId ? p.get(r.partyId) : null, lot: r.lotId ? l.get(r.lotId) : null })), total: live.reduce((s, r) => s + Number(r.amount), 0), by: [...Map.groupBy(live, (r) => r.category)].map(([category, g]) => ({ category, amount: g.reduce((s, r) => s + Number(r.amount), 0) })).sort((m, n) => n.amount - m.amount) };
});
route("post", "/api/expenses", { perm: "cash.write", feature: "costing", body: z.object({ date: zDate, category: z.string().trim().min(1, "কিসের খরচ বাছুন।").max(40), amount, accountId: zId.nullish(), partyId: zId.nullish(), credit: z.boolean().default(false), overhead: z.boolean().default(true), lotId: zId.nullish(), note }) }, async (x) => {
  const { credit, ...b } = x.body; await past(x, b.date); if (credit && !b.partyId) throw bad("কার কাছে বাকি তা বাছুন।", "Choose who is owed.");
  let id: string;
  if (credit) { id = (await x.db.expense.create({ data: { ...b, accountId: null, overhead: b.lotId ? false : b.overhead } as any })).id; await post(x.db, x.me.memberId, [{ book: "party", subjectId: b.partyId!, date: b.date, amount: -b.amount, kind: "expense", refType: "Expense", refId: id, note: b.note }]); }
  else id = (await spend(x, { ...b, overhead: b.lotId ? false : b.overhead })).id;
  await x.audit("create", "Expense", id, null, x.body); return { id };
});
route("post", "/api/expenses/:id/undo", { perm: "cash.write", feature: "costing", body: z.object({ reason: z.string().trim().min(2, "কেন বাতিল লিখুন।").max(200) }) }, async (x) => {
  const e = await x.db.expense.findUnique({ where: { id: x.p.id! } }); if (!e) throw notFound(); if (e.reversedAt) return { again: true }; await openPeriod(x, e.date);
  await undoLedger(x, "Expense", e.id, e.date, x.body.reason); await x.db.expense.update({ where: { id: e.id }, data: { reversedAt: new Date() } }); await x.audit("undo", "Expense", e.id, { amount: e.amount, category: e.category }, x.body);
});

/** ---------- চেক ও PDC: ভাঙানোর আগে কোনো খাতায় ওঠে না ---------- */
route("get", "/api/cheques", { perm: "cash.read" }, async (x) => { const p = new Map((await x.db.party.findMany({ select: { id: true, name: true } })).map((v) => [v.id, v.name])); return (await x.db.cheque.findMany({ orderBy: [{ date: "asc" }], take: 500 })).map((c) => ({ ...c, party: p.get(c.partyId), due: c.status === "pending" && c.date <= x.today })); });
route("post", "/api/cheques", { perm: "cash.write", feature: "costing", body: z.object({ direction: z.enum(["in", "out"]), partyId: zId, no: z.string().trim().min(1, "চেক নম্বর লিখুন।").max(40), bank: z.string().trim().min(1, "ব্যাংকের নাম লিখুন।").max(80), date: zDate, amount, accountId: zId.nullish(), note }) }, async (x) => {
  if (!(await x.db.party.count({ where: { id: x.body.partyId } }))) throw notFound(); const c = await x.db.cheque.create({ data: x.body as any }); await x.audit("create", "Cheque", c.id, null, x.body); return { id: c.id };
});
route("post", "/api/cheques/:id/move", { perm: "cash.write", feature: "costing", body: z.object({ to: z.enum(["cleared", "bounced", "cancelled"]), date: zDate, accountId: zId.nullish(), note }) }, async (x) => {
  await x.db.$queryRaw`SELECT 1 FROM "Cheque" WHERE "id" = ${x.p.id!}::uuid AND "factoryId" = current_factory() FOR UPDATE`; const c = await x.db.cheque.findUnique({ where: { id: x.p.id! } }), b = x.body; if (!c) throw notFound();
  if (c.status !== "pending") throw conflict("এই চেকের কাজ শেষ।", "This cheque is already closed.", "BAD_STATE");
  if (b.to === "cleared") { if (b.date < c.date) throw bad("চেকের তারিখের আগে ভাঙানো লেখা যায় না।", "A cheque cannot clear before its date."); await past(x, b.date); await partyMoney(x, { partyId: c.partyId, dir: c.direction as "in" | "out", amount: Number(c.amount), accountId: b.accountId ?? c.accountId, date: b.date, kind: "cheque", refType: "Cheque", refId: c.id, note: `চেক ${c.no}, ${c.bank}` }); }
  await x.db.cheque.update({ where: { id: c.id }, data: { status: b.to, doneDate: b.date, note: b.note ?? c.note } }); await x.audit(b.to, "Cheque", c.id, { status: c.status }, { ...b, amount: c.amount });
});

/** ---------- দৈনিক ক্যাশ মেলানো ---------- */
route("get", "/api/cash/expected", { perm: "cash.read", q: z.object({ accountId: zId.optional(), date: zDate }) }, async (x) => { const a = await account(x, x.q.accountId); return { accountId: a.id, name: a.name, expected: await upto(x, a.id, x.q.date) }; });
route("post", "/api/cash/count", { perm: "cash.write", feature: "costing", body: z.object({ accountId: zId.nullish(), date: zDate, counted: zMoney, note, adjust: z.boolean().default(false) }) }, async (x) => {
  const b = x.body; await past(x, b.date); const a = await account(x, b.accountId), expected = await upto(x, a.id, b.date), diff = b.counted - expected;
  if (diff && !b.note) throw bad(`খাতায় আছে ${formatTaka(expected)}, গুনে ${formatTaka(b.counted)}। পার্থক্যের কারণ লিখুন।`, "Write why the count differs.", "NEED_NOTE");
  const c = await x.db.cashCount.create({ data: { accountId: a.id, date: b.date, counted: b.counted, expected, note: b.note, by: x.me.memberId } as any });
  if (diff && b.adjust) await post(x.db, x.me.memberId, [{ book: "cash", subjectId: a.id, date: b.date, amount: diff, kind: "cash_diff", refType: "CashCount", refId: c.id, note: b.note }]);
  await x.audit("count", "CashCount", c.id, null, { ...b, expected }); return { diff, expected };
});

/** ---------- দিন ও মাস বন্ধ ---------- */
route("get", "/api/periods", { perm: "cash.read" }, async (x) => { const m = new Map((await x.db.member.findMany({ select: { id: true, name: true } })).map((v) => [v.id, v.name])); return (await x.db.periodClose.findMany({ orderBy: [{ closedAt: "desc" }], take: 100 })).map((p) => ({ ...p, by: p.closedBy ? m.get(p.closedBy) : null, opener: p.reopenedBy ? m.get(p.reopenedBy) : null })); });
route("post", "/api/periods/close", { perm: "cash.write", feature: "costing", body: z.object({ kind: z.enum(["day", "month"]), period: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/), confirm: z.boolean().default(false) }) }, async (x) => {
  const { kind, period, confirm } = x.body; if ((kind === "month") !== (period.length === 7)) throw bad("মাস বা দিন ঠিক করে বাছুন।", "Choose a valid period.");
  if (kind === "month" ? period >= x.today.slice(0, 7) : period > x.today) throw bad(kind === "month" ? "মাস শেষ হওয়ার পরে মাস বন্ধ করুন।" : "সামনের দিন বন্ধ করা যায় না।", "This period has not ended yet.");
  if (await x.db.periodClose.count({ where: { active: true, kind, period } })) throw conflict("এটি আগেই বন্ধ।", "Already closed.");
  const [a, b] = kind === "month" ? [period + "-01", period + "-31"] : [period, period], open: string[] = [], add = (n: number, s: string) => { if (n) open.push(`${n}টি ${s}`); };
  add(await x.db.wageRun.count({ where: { status: { in: ["draft", "checked"] }, to: { gte: a, lte: b } } }), "মজুরি হিসাব চূড়ান্ত হয়নি"); add(await x.db.workEntry.count({ where: { status: { in: ["submitted", "review"] }, date: { gte: a, lte: b } } }), "কাজ অনুমোদন বা যাচাই বাকি"); add(await x.db.delivery.count({ where: { status: { not: "cancelled" }, date: { gte: a, lte: b }, id: { notIn: (await x.db.invoice.findMany({ where: { status: { not: "cancelled" }, deliveryId: { not: null } }, select: { deliveryId: true } })).map((i) => i.deliveryId!) } } }), "চালানের বিল হয়নি");
  if (open.length && !confirm) throw conflict(`${open.join(", ")}। বন্ধ করলে এগুলো এই তারিখে আর লেখা যাবে না। তবু বন্ধ করবেন?`, "Some work is still open in this period.", "CONFIRM", { confirm: ["open_items"] });
  const p = await x.db.periodClose.create({ data: { kind, period, closedBy: x.me.memberId } as any }); await x.audit("close", "PeriodClose", p.id, null, { kind, period, open }); return { id: p.id };
});
route("post", "/api/periods/:id/reopen", { perm: "cash.read", feature: "costing", body: z.object({ reason: z.string().trim().min(3, "কেন খুলছেন লিখুন।").max(300) }) }, async (x) => {
  if (x.me.role !== "owner") throw new Fail(403, "FORBIDDEN", "শুধু মালিক বন্ধ হিসাব খুলতে পারেন।", "Only the owner can reopen a closed period.");
  const p = await x.db.periodClose.findUnique({ where: { id: x.p.id! } }); if (!p) throw notFound(); if (!p.active) throw conflict("এটি খোলা আছে।", "Already open.");
  await x.db.periodClose.update({ where: { id: p.id }, data: { active: false, reopenedBy: x.me.memberId, reopenReason: x.body.reason } }); await x.audit("reopen", "PeriodClose", p.id, { kind: p.kind, period: p.period }, x.body);
});
