import { z } from "zod";
import { addDays, daysBetween, deliveryRisk, earnFromWork, mulDiv, weekStartOf, workingDays } from "@k/core";
import { hasFeature, notFound, route, zDate, zId, type Ctx } from "../lib/http.ts";
import { rateCards } from "../lib/work.ts";
import { settingsOf } from "../lib/setup.ts";
import { balances } from "../lib/ledger.ts";
import { ageing } from "./sales.ts";
import { wageForecast } from "./wage.ts";
import { teamWhere } from "./workers.ts";

/** এখনো হিসাব না হওয়া কাজ ও হাজিরা থেকে আনুমানিক মজুরি। চূড়ান্ত অঙ্ক সবসময় মজুরি হিসাবের। */
export async function estimateWage(x: Pick<Ctx, "db" | "me">, from: string, to: string, by?: "lot") {
  const { wage } = await settingsOf(x.db, x.me.factoryId, to);
  const [rows, cards, workers, structures, att] = await Promise.all([
    x.db.workEntry.findMany({ where: { date: { gte: from, lte: to }, status: { notIn: ["review", "returned", "corrected"] } }, select: { id: true, date: true, workerId: true, teamId: true, productId: true, stepId: true, size: true, goodM: true, lotId: true, kind: true } }), rateCards(x.db as any), x.db.worker.findMany({ select: { id: true, grade: true, wageType: true } }),
    x.db.wageStructure.findMany({ orderBy: [{ from: "asc" }, { createdAt: "asc" }] }), x.db.attendance.findMany({ where: { date: { gte: from, lte: to }, status: { in: ["present", "half", "leave", "holiday"] } }, select: { workerId: true, status: true, workedMin: true, date: true } }),
  ]);
  const who = new Map(workers.map((w) => [w.id, w])); let piece = 0, time = 0; const lots = new Map<string, number>();
  for (const [k, g] of Map.groupBy(rows.filter((r) => r.kind !== "repair" || wage.repairPay !== "none"), (r) => (r.workerId ?? r.teamId ?? "") + (by === "lot" ? "|" + (r.lotId ?? "") : ""))) {
    const w = who.get(g[0]!.workerId ?? "");
    if (w && ["daily", "hourly", "monthly"].includes(w.wageType)) continue;
    const s = earnFromWork(g.map((r) => ({ id: r.id, date: r.date, productId: r.productId, stepId: r.stepId, size: r.size, qtyM: Number(r.goodM) })), cards, w?.grade ?? null, { from, to, weekStart: wage.weekStart }).groups.reduce((a, b) => a + b.amount, 0);
    piece += s; if (by === "lot") { const l = k.split("|")[1]!; lots.set(l, (lots.get(l) ?? 0) + s); }
  }
  for (const [id, a] of Map.groupBy(att, (r) => r.workerId)) {
    const w = who.get(id), s = structures.filter((v) => v.workerId === id && v.from <= to).at(-1);
    if (!w || !s) continue;
    const units = a.reduce((n, r) => n + (r.status === "half" ? 1 : 2), 0);
    if (w.wageType === "daily") time += mulDiv(Number(s.dailyRate ?? 0), units, 2);
    else if (w.wageType === "hourly") time += mulDiv(Number(s.hourlyRate ?? 0), a.reduce((n, r) => n + r.workedMin, 0), 60);
    else if (["monthly", "mixed"].includes(w.wageType)) time += mulDiv(Number(s.basic ?? 0) + Number(s.da) + Number(s.houseRent) + Number(s.medical) + Number(s.transport) + Number(s.food), Math.min(daysBetween(from, to) + 1, 30), 30);
  }
  return { piece, time, total: piece + time, lots };
}
/** একই তালিকা থেকে সংখ্যা ও পেছনের তালিকা, তাই দুটো মেলে */
export async function lotBoard(x: Pick<Ctx, "db">, where: object = { status: { in: ["created", "running", "paused"] } }) {
  const lots = await x.db.lot.findMany({ where, orderBy: [{ priority: "desc" }, { dueDate: "asc" }, { createdAt: "asc" }], take: 500 });
  const ids = lots.map((l) => l.id);
  const [steps, sums, names, products, subs] = await Promise.all([x.db.productStep.findMany({ orderBy: { seq: "asc" } }), x.db.$queryRaw<any[]>`SELECT "lotId", "stepId", sum("goodM")::float8 AS good, sum("rejectM")::float8 AS reject, max("receivedAt") AS last FROM "WorkEntry" WHERE "factoryId" = current_factory() AND "lotId" = ANY(${ids}::uuid[]) AND "status" NOT IN ('review', 'returned', 'corrected') GROUP BY 1, 2`, x.db.step.findMany(), x.db.product.findMany(), x.db.subJob.findMany({ where: { lotId: { in: ids }, direction: "out" } })]);
  const sn = new Map(names.map((s) => [s.id, s.name])), pn = new Map(products.map((p) => [p.id, p])), S = new Map(sums.map((s) => [s.lotId + s.stepId, s]));
  return lots.map((l) => {
    const list = steps.filter((s) => s.productId === l.productId).map((s) => { const w = S.get(l.id + s.stepId), sub = subs.filter((j) => j.lotId === l.id && j.stepId === s.stepId); return { stepId: s.stepId, name: sn.get(s.stepId)!, goodM: Math.round(w?.good ?? 0) + sub.reduce((a, j) => a + Number(j.goodM), 0), rejectM: Math.round(w?.reject ?? 0) + sub.reduce((a, j) => a + Number(j.rejectM) + Number(j.lostM), 0), outM: sub.filter((j) => j.status !== "closed").reduce((a, j) => a + Number(j.qtyM) - Number(j.goodM) - Number(j.rejectM) - Number(j.lostM), 0), last: w?.last as Date | undefined }; });
    // যে ধাপে আগের ধাপের ভালো পিস জমে আছে সেখানেই লট
    let at = list.findIndex((s, i) => (i ? list[i - 1]!.goodM : Number(l.qtyM)) - s.goodM - s.rejectM > 0);
    if (at < 0) at = list.length - 1;
    const lastMove = list.map((s) => s.last?.getTime() ?? 0).reduce((a, b) => Math.max(a, b), 0), since = l.status === "paused" ? l.statusAt : new Date(Math.max(lastMove, l.statusAt.getTime()));
    return { ...l, product: pn.get(l.productId)?.name, unit: pn.get(l.productId)?.unit, steps: list, at: list[at]?.stepId ?? null, waitingM: at >= 0 && list[at] ? Math.max(0, (at ? list[at - 1]!.goodM : Number(l.qtyM)) - list[at]!.goodM - list[at]!.rejectM) : 0, since, doneM: list.at(-1)?.goodM ?? 0 };
  });
}
export async function orderRisk(x: Ctx) {
  const orders = await x.db.order.findMany({ where: { status: { in: ["confirmed", "production", "part_delivered"] } }, orderBy: { dueDate: "asc" } });
  if (!orders.length) return [];
  const { wage } = await settingsOf(x.db, x.me.factoryId), holidays = new Set((await x.db.holiday.findMany({ where: { date: { gte: x.today } } })).map((h) => h.date));
  const lines = await x.db.orderLine.findMany({ where: { orderId: { in: orders.map((o) => o.id) } } }), lots = await lotBoard(x, { orderId: { in: orders.map((o) => o.id) } });
  const parties = new Map((await x.db.party.findMany({ where: { id: { in: orders.map((o) => o.partyId) } } })).map((p) => [p.id, p.name]));
  const last = await x.db.productStep.findMany({ orderBy: { seq: "asc" } }), week = await x.db.workEntry.findMany({ where: { date: { gte: addDays(x.today, -7), lt: x.today }, status: { notIn: ["review", "returned", "corrected"] } }, select: { productId: true, stepId: true, goodM: true, date: true } });
  const avg = (productId: string) => { const s = last.filter((p) => p.productId === productId).at(-1)?.stepId, r = week.filter((w) => w.productId === productId && w.stepId === s), days = new Set(r.map((w) => w.date)).size; return days ? r.reduce((a, w) => a + Number(w.goodM), 0) / days : 0; };
  return orders.map((o) => {
    const own = lines.filter((l) => l.orderId === o.id), qtyM = own.reduce((s, l) => s + Number(l.qtyM), 0), doneM = lots.filter((l) => l.orderId === o.id).reduce((s, l) => s + l.doneM, 0);
    const daily = [...new Set(own.map((l) => l.productId))].reduce((s, p) => s + avg(p), 0), left = o.dueDate ? (o.dueDate < x.today ? 0 : workingDays(x.today, o.dueDate, { weekly: wage.weekly, holidays })) : null;
    return { id: o.id, code: o.code, party: parties.get(o.partyId), dueDate: o.dueDate, status: o.status, qtyM, doneM, remainingM: Math.max(0, qtyM - doneM), dailyM: Math.round(daily), daysLeft: left, ...(left === null ? { needDays: null, late: false } : deliveryRisk({ remaining: Math.max(0, qtyM - doneM), dailyAvg: daily, workingDaysLeft: left })) };
  });
}
export async function stockNow(x: Pick<Ctx, "db">, owned = true) {
  const g = await x.db.stockMove.groupBy({ by: ["materialId"], where: { owned }, _sum: { qtyM: true, value: true } }) as any[];
  return new Map(g.map((r) => [r.materialId as string, { qtyM: Number(r._sum.qtyM ?? 0), value: Number(r._sum.value ?? 0) }]));
}
route("get", "/api/dashboard", {}, async (x) => {
  const { wage } = await settingsOf(x.db, x.me.factoryId), from = weekStartOf(x.today, wage.weekStart), out: any = { today: x.today, weekFrom: from };
  const f = await x.db.factory.findUniqueOrThrow({ where: { id: x.me.factoryId }, select: { mode: true } }), full = f.mode === "full" && x.can("production.read");
  if (x.can("worker.read")) {
    const ids = (await x.db.worker.findMany({ where: { status: "active", ...teamWhere(x, "worker.read") }, select: { id: true } })).map((w) => w.id);
    const a = await x.db.attendance.groupBy({ by: ["status"], where: { date: x.today, workerId: { in: ids } }, _count: true }) as any[], n = (s: string) => a.find((r) => r.status === s)?._count ?? 0;
    out.attendance = { total: ids.length, present: n("present") + n("half"), absent: n("absent"), leave: n("leave"), left: ids.length - a.reduce((s, r) => s + r._count, 0) };
    const teams = x.scope("work.read") === "team" ? { OR: [{ workerId: { in: ids } }, { teamId: { in: x.me.teamIds } }] } : {};
    const g = await x.db.workEntry.groupBy({ by: ["productId", "stepId"], where: { date: x.today, status: { notIn: ["review", "returned", "corrected"] }, ...teams }, _sum: { goodM: true, rejectM: true } }) as any[];
    out.work = { goodM: g.reduce((s, r) => s + Number(r._sum.goodM), 0), rejectM: g.reduce((s, r) => s + Number(r._sum.rejectM), 0), rows: g.map((r) => ({ productId: r.productId, stepId: r.stepId, goodM: Number(r._sum.goodM), rejectM: Number(r._sum.rejectM) })), waiting: await x.db.workEntry.count({ where: { status: "submitted", ...teams } }) };
  }
  if (x.can("work.review")) { out.review = await x.db.reviewItem.count({ where: { status: "open" } }); out.disputes = await x.db.dispute.count({ where: { status: "open" } }); }
  if (x.can("rate.read")) out.missing = await x.db.workEntry.count({ where: { rateMissing: true, status: { notIn: ["returned", "corrected"] } } });
  if (x.can("wage.read")) { const e = await estimateWage(x, from, x.today); out.week = { from, to: x.today, total: e.total, piece: e.piece, time: e.time }; out.deadlines = await x.db.wageRun.findMany({ where: { status: { in: ["draft", "checked", "approved", "part_paid"] } }, select: { id: true, name: true, payBy: true, status: true, total: true, from: true, to: true }, orderBy: { payBy: "asc" }, take: 5 }); out.settlements = await x.db.settlement.findMany({ where: { status: "due" }, select: { id: true, workerId: true, payBy: true } }); }
  if (x.can("advance.approve")) out.advances = await x.db.loan.count({ where: { status: "asked" } });
  if (x.can("leave.write")) out.leaves = await x.db.leaveRequest.count({ where: { status: "asked" } });
  if (full) {
    const lots = await lotBoard(x), stuck = lots.filter((l) => l.status === "paused" || (l.status === "running" && Date.now() - l.since.getTime() > 86_400_000));
    out.lots = { running: lots.filter((l) => l.status === "running").length, stuck: stuck.map((l) => ({ id: l.id, code: l.code, product: l.product, since: l.since, status: l.status, reason: l.pauseReason, step: l.steps.find((s) => s.stepId === l.at)?.name })) };
    if (x.can("sales.read")) out.orders = (await orderRisk(x)).slice(0, 6);
    if (x.can("stock.read")) { const s = await stockNow(x); out.low = (await x.db.material.findMany({ where: { active: true, lowM: { gt: 0 } } })).filter((m) => (s.get(m.id)?.qtyM ?? 0) <= Number(m.lowM)).map((m) => ({ id: m.id, name: m.name, unit: m.unit, qtyM: s.get(m.id)?.qtyM ?? 0, lowM: m.lowM })); }
  }
  if (f.mode === "full" && hasFeature(x.features, "costing")) {
    const on = ((await x.db.factory.findUniqueOrThrow({ where: { id: x.me.factoryId }, select: { modules: true } })).modules ?? []) as string[];
    if (on.includes("sales") && x.can("sales.read")) { const d = await ageing(x); out.dues = { total: d.filter((r) => r.balance > 0).reduce((s, r) => s + r.balance, 0), late: d.reduce((s, r) => s + r.late, 0) }; }
    if (on.includes("cash") && x.can("cash.read")) out.cash = { total: [...(await balances(x.db, "cash")).values()].reduce((s, v) => s + v, 0), cheques: await x.db.cheque.count({ where: { status: "pending", date: { lte: addDays(x.today, 2) } } }) };
  }
  return out;
});
route("get", "/api/forecast", { perm: "wage.read" }, async (x) => { const from = addDays(x.today, -6), e = await estimateWage(x, from, x.today); return { runs: await wageForecast(x), week: e.total, from, to: x.today }; });

/** ---------- বার্তা ও audit ---------- */
route("get", "/api/notifications", {}, (x) => x.db.notification.findMany({ where: { memberId: x.me.memberId }, orderBy: { at: "desc" }, take: 100 }));
route("post", "/api/notifications/read", { readonlyOk: true }, async (x) => { await x.db.notification.updateMany({ where: { memberId: x.me.memberId, readAt: null }, data: { readAt: new Date() } }); });
route("put", "/api/notifications/choices", { body: z.object({ choices: z.record(z.string().max(20), z.boolean()) }) }, async (x) => { await x.db.member.update({ where: { id: x.me.memberId }, data: { notify: x.body.choices } }); });
route("get", "/api/notifications/choices", {}, async (x) => (await x.db.member.findUnique({ where: { id: x.me.memberId } }))?.notify ?? {});
route("get", "/api/audit", { perm: "audit.read", q: z.object({ from: zDate, to: zDate, entity: z.string().max(40).optional(), by: zId.optional(), before: z.string().max(40).optional() }) }, async (x) => x.db.auditLog.findMany({ where: { at: { gte: new Date(x.q.from + "T00:00:00+06:00"), lt: x.q.before ? new Date(x.q.before) : new Date(addDays(x.q.to, 1) + "T00:00:00+06:00") }, ...(x.q.entity ? { entity: x.q.entity } : {}), ...(x.q.by ? { by: x.q.by } : {}) }, orderBy: { at: "desc" }, take: 200 }));
export { notFound };
import { db } from "../lib/db.ts";
route("post", "/api/devices/push", { body: z.object({ token: z.string().max(400).nullable() }), readonlyOk: true }, async (x) => { if (x.me.deviceId) await db.platform.device.update({ where: { id: x.me.deviceId }, data: { pushToken: x.body.token } }); });
