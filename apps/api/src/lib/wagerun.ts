import { addDays, addMonths, addWorkingDays, amountOf, bn, computeSlip, dayCount, daysInMonth, earnFromWork, eachDay, fineAllowed, formatQty, formatRate, formatTaka, mulDiv, overtimePay, pickRate, splitTeam, weekday, type LawSettings, type LoanInput, type RateCard, type SlipLine, type WorkRow } from "@k/core";
import type { Ctx } from "./http.ts";
import { bad, conflict } from "./http.ts";
import { rateCards } from "./work.ts";
import { settingsOf, type WageSettings } from "./setup.ts";
import { balances } from "./ledger.ts";
import { open } from "./crypto.ts";

export const FINAL = ["approved", "part_paid", "paid", "locked"];
interface Raw { id: string; date: string; workerId: string | null; teamId: string | null; members: { workerId: string; code: string; weight: number | null }[] | null; productId: string; stepId: string; size: string | null; lotId: string | null; kind: string; good: number; reject: number; rejectReason: string | null; runId: string | null; ofRepair: boolean }
export interface Bonus { kind: "festival" | "target" | "flat"; label: string; amount?: number; pct?: number; productId?: string; stepId?: string; targetM?: number; workerIds?: string[] }

/** এক খোঁজেই সব লাইন; ৪০,০০০ লাইনও এখানে এক query */
async function loadWork(x: Ctx, where: "new" | "paid", to: string, from: string, runId: string): Promise<Raw[]> {
  const rows = where === "new"
    ? await x.db.$queryRaw<any[]>`SELECT e."id", e."date", e."workerId", e."teamId", e."members", e."productId", e."stepId", e."size", e."lotId", e."kind", e."goodM"::float8 AS good, e."rejectM"::float8 AS reject, e."rejectReason", e."runId", e."correctsId"
        FROM "WorkEntry" e
        WHERE e."factoryId" = current_factory() AND e."status" IN ('approved', 'in_wage') AND (e."runId" IS NULL OR e."runId" = ${runId}::uuid) AND e."date" <= ${to}`
    : await x.db.$queryRaw<any[]>`SELECT e."id", e."date", e."workerId", e."teamId", e."members", e."productId", e."stepId", e."size", e."lotId", e."kind", e."goodM"::float8 AS good, e."rejectM"::float8 AS reject, e."rejectReason", e."runId", e."correctsId"
        FROM "WorkEntry" e
        WHERE e."factoryId" = current_factory() AND e."status" = 'locked' AND e."date" BETWEEN ${from} AND ${to} AND e."runId" <> ${runId}::uuid`;
  // সংশোধনী কম থাকে, তাই আসলগুলো আলাদা খোঁজা। self-join করলে হঠাৎ অনেক লাইন ঢোকার পর (statistics পুরোনো) মিনিট লেগে যেত।
  const fixes = [...new Set(rows.flatMap((r) => (r.correctsId ? [r.correctsId as string] : [])))];
  const repairs = new Set(fixes.length ? (await x.db.workEntry.findMany({ where: { id: { in: fixes }, kind: "repair" }, select: { id: true } })).map((r) => r.id) : []);
  for (const r of rows) r.ofRepair = !!r.correctsId && repairs.has(r.correctsId);
  return rows;
}

export async function buildRun(x: Ctx, runId: string) {
  const run = await x.db.wageRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status !== "draft") throw conflict("শুধু খসড়া হিসাব নতুন করে করা যায়।", "Only a draft can be recalculated.", "BAD_STATE");
  const { from, to } = run;
  const { wage: set, law, raw } = await settingsOf(x.db, x.me.factoryId, to);
  const pf = raw.pf ?? { on: false, workerBp: 0 };
  // আগের হিসাব থেকে ছেড়ে আবার ধরা, যাতে নতুন অনুমোদিত কাজও আসে
  await x.db.workEntry.updateMany({ where: { runId, status: "in_wage" }, data: { status: "approved", runId: null } });
  await x.db.idleTime.updateMany({ where: { runId }, data: { runId: null } });
  await x.db.attendance.updateMany({ where: { runId }, data: { runId: null } });
  await x.db.wageSlip.deleteMany({ where: { runId } });

  const allWorkers = await x.db.worker.findMany({ orderBy: { code: "asc" } });
  const workers = allWorkers.filter((w) => w.payCycle === run.cycle && (!run.unitId || w.unitId === run.unitId) && w.joinDate <= to && (!w.leaveDate || w.leaveDate >= from || w.status === "active"));
  const inRun = new Set(workers.map((w) => w.id)), byId = new Map(allWorkers.map((w) => [w.id, w]));
  const cards = await rateCards(x.db);
  const [products, steps, structures, attendance, holidays, idle, cuts, loans, minWages, prevRuns] = await Promise.all([
    x.db.product.findMany({ select: { id: true, name: true, unit: true } }), x.db.step.findMany({ select: { id: true, name: true } }),
    x.db.wageStructure.findMany({ orderBy: [{ from: "asc" }, { createdAt: "asc" }] }), x.db.attendance.findMany({ where: { date: { gte: from, lte: to } } }), x.db.holiday.findMany({ where: { date: { gte: from, lte: to } } }),
    x.db.idleTime.findMany({ where: { paid: true, runId: null, date: { lte: to } } }), x.db.wageCut.findMany({ where: { status: "approved", left: { gt: 0 }, date: { lte: to } }, orderBy: { date: "asc" } }),
    x.db.loan.findMany({ where: { status: "active", date: { lte: to } }, orderBy: { date: "asc" } }), x.db.minimumWage.findMany({ where: { from: { lte: to } }, orderBy: { from: "asc" } }),
    x.db.wageRun.findMany({ where: { status: { in: FINAL }, to: { lt: from }, cycle: run.cycle }, orderBy: { to: "desc" }, take: 1 }),
  ]);
  const name = new Map([...products, ...steps].map((p) => [p.id, p.name])), unit = new Map(products.map((p) => [p.id, p.unit]));
  const prior = await balances(x.db, "wage"), loanLeft = await balances(x.db, "advance", loans.map((l) => l.id));
  const previous = new Map(prevRuns[0] ? (await x.db.wageSlip.findMany({ where: { runId: prevRuns[0].id }, select: { workerId: true, gross: true } })).map((s) => [s.workerId, Number(s.gross)]) : []);
  const att = Map.groupBy(attendance, (a) => a.workerId), struct = Map.groupBy(structures, (s) => s.workerId), attKey = new Map(attendance.map((a) => [a.workerId + a.date, a.status]));

  const payable = (r: Raw) => (r.kind === "repair" || r.ofRepair ? (set.repairPay === "none" ? 0 : r.good) : r.good + (set.faultPay && ["material", "machine"].includes(r.rejectReason ?? "") ? r.reject : 0));
  const repairRate = (r: Raw): number | null | undefined => (set.repairPay === "rate" && (r.kind === "repair" || r.ofRepair) ? (pickRate(cards, { ...r, grade: null }) as { repairRateE4?: number | null } | null)?.repairRateE4 ?? 0 : undefined);
  const toRow = (r: Raw): WorkRow => ({ id: r.id, date: r.date, productId: r.productId, stepId: r.stepId, size: r.size, qtyM: payable(r), rateE4: repairRate(r) });
  const period = { from, to, weekStart: set.weekStart };

  const fresh = (await loadWork(x, "new", to, from, runId)).filter((r) => (r.workerId ? inRun.has(r.workerId) : true));
  // লট চুক্তির কাজের পিসে মজুরি নেই; চুক্তির টাকা একবারে
  const contracts = await x.db.lot.findMany({ where: { contractAmount: { not: null }, status: "done", doneDate: { lte: to } } });
  const contractLots = new Set((await x.db.lot.findMany({ where: { contractAmount: { not: null } }, select: { id: true } })).map((l) => l.id));
  const lateMin = fresh.reduce((m, r) => (r.date < m ? r.date : m), from);
  const oldPaid = lateMin < from ? await loadWork(x, "paid", addDays(from, -1), addMonths(lateMin, -1), runId) : [];
  const oldRuns = lateMin < from ? await x.db.wageRun.findMany({ where: { status: { in: FINAL }, to: { gte: addMonths(lateMin, -1) } } }) : [];

  const lines = new Map<string, SlipLine[]>(workers.map((w) => [w.id, []])), used: string[] = [], unpriced: string[] = [];
  const pieceLabel = (g: { productId: string; stepId: string; size: string | null }) => `${name.get(g.productId)} · ${name.get(g.stepId)}${g.size ? ` · ${bn(g.size)}` : ""}`;

  /** ---- একক কাজ ---- */
  const solo = Map.groupBy(fresh.filter((r) => r.workerId && !contractLots.has(r.lotId ?? "")), (r) => r.workerId!);
  const pieceDays = new Map<string, Set<string>>();
  for (const [id, rows] of solo) {
    const w = byId.get(id)!, out = lines.get(id)!;
    if (["daily", "hourly", "monthly"].includes(w.wageType)) { used.push(...rows.map((r) => r.id)); continue; }
    pieceDays.set(id, new Set(rows.map((r) => r.date)));
    const now = rows.filter((r) => r.date >= from), late = rows.filter((r) => r.date < from);
    const e = earnFromWork(now.map(toRow), cards, w.grade, period);
    const miss = new Set(e.unpriced.map((r) => r.id));
    unpriced.push(...miss); used.push(...now.filter((r) => !miss.has(r.id)).map((r) => r.id));
    for (const g of e.groups) if (g.qtyM || g.amount) out.push({ kind: "piece", label: pieceLabel(g), qtyM: g.qtyM, rateE4: g.rateE4, amount: g.amount, how: `${formatQty(g.qtyM)} ${unit.get(g.productId)} × ${formatRate(g.rateE4)} = ${formatTaka(g.amount)} (${formatQty(g.days * 1000)} দিনের কাজ)` });
    /** ---- দেরির কাজ ও লক হওয়া কাজের সংশোধন: ওই ভাগের নতুন মোট − আগে ধরা মোট ---- */
    const paid = oldPaid.filter((r) => r.workerId === id && !contractLots.has(r.lotId ?? ""));
    for (const [, group] of Map.groupBy(late, (r) => [r.productId, r.stepId, r.size ?? "", r.date].join("|"))) {
      const f = group[0]!, old = oldRuns.find((o) => o.cycle === run.cycle && o.from <= f.date && o.to >= f.date), p = { from: old?.from ?? f.date, to: old?.to ?? f.date, weekStart: set.weekStart };
      const same = paid.filter((r) => r.productId === f.productId && r.stepId === f.stepId && r.date >= p.from && r.date <= p.to);
      const base = earnFromWork(same.map(toRow), cards, w.grade, p), all = earnFromWork([...same, ...group].map(toRow), cards, w.grade, p);
      if (all.unpriced.some((u) => group.some((g) => g.id === u.id))) { unpriced.push(...group.map((g) => g.id)); continue; }
      const sum = (g: { amount: number }[]) => g.reduce((s, v) => s + v.amount, 0), amount = sum(all.groups) - sum(base.groups), qtyM = group.reduce((s, r) => s + payable(r), 0);
      paid.push(...group); used.push(...group.map((r) => r.id));
      const correction = group.every((r) => r.kind === "correction");
      out.push({ kind: correction ? "correction" : "late", label: `${correction ? "আগের হিসাবের সংশোধন" : "দেরিতে আসা কাজ"}: ${pieceLabel(f)} (${f.date})`, qtyM, amount, ref: f.date, how: `${f.date} তারিখের কাজ ${formatQty(qtyM)} ${unit.get(f.productId)}। ওই দিনের নতুন মোট ${formatTaka(sum(all.groups))} − আগে ধরা ${formatTaka(sum(base.groups))}` });
    }
  }
  /** ---- দলের কাজ: একই পণ্য, ধাপ ও একই ভাগের পিস একসাথে, তারপর একবার round ও ভাগ ---- */
  const teamRows = fresh.filter((r) => r.teamId && r.members && !contractLots.has(r.lotId ?? ""));
  const resolved = teamRows.map((r) => ({ r, members: r.members!.map((m) => ({ ...m, weight: m.weight ?? ({ present: 1000, half: 500 } as Record<string, number>)[attKey.get(m.workerId + r.date) ?? "present"] ?? 0 })).filter((m) => m.weight > 0) }));
  for (const [, group] of Map.groupBy(resolved, (t) => [t.r.teamId, t.r.productId, t.r.stepId, t.r.size ?? "", t.r.date < from ? t.r.date : "", JSON.stringify(t.members.map((m) => [m.workerId, m.weight]))].join("|"))) {
    const f = group[0]!, members = f.members;
    if (!members.length || !members.some((m) => inRun.has(m.workerId))) continue;
    if (!members.every((m) => inRun.has(m.workerId))) throw conflict(`দলের সবার মজুরির মেয়াদ এক নয় (${members.map((m) => byId.get(m.workerId)?.name).join(", ")})। শ্রমিকের পেজে মেয়াদ এক করুন।`, "Team members have different pay cycles.", "TEAM_CYCLE");
    const e = earnFromWork(group.map((t) => toRow(t.r)), cards, null, period);
    if (e.unpriced.length) { unpriced.push(...e.unpriced.map((r) => r.id)); }
    const miss = new Set(e.unpriced.map((r) => r.id));
    used.push(...group.filter((t) => !miss.has(t.r.id)).map((t) => t.r.id));
    for (const g of e.groups) {
      const parts = splitTeam(g.amount, members), all = members.reduce((s, m) => s + m.weight, 0);
      members.forEach((m, i) => { if (parts[i]) lines.get(m.workerId)!.push({ kind: "team", label: `দলের কাজ: ${pieceLabel(g)}`, qtyM: g.qtyM, rateE4: g.rateE4, amount: parts[i]!, how: `দলের ${formatQty(g.qtyM)} ${unit.get(g.productId)} × ${formatRate(g.rateE4)} = ${formatTaka(g.amount)}। ভাগ ${formatQty(Math.round((m.weight * 100_000) / all))}%` }); });
    }
  }
  /** ---- লট চুক্তি ---- */
  const paidLots = new Set((await x.db.wageRun.findMany({ where: { id: { not: runId }, status: { not: "cancelled" } }, select: { lateLots: true } })).flatMap((r) => r.lateLots as string[]));
  const lotIds: string[] = [];
  for (const lot of contracts) {
    if (paidLots.has(lot.id) || !lot.contractTeamId) continue;
    const members = allWorkers.filter((w) => w.teamId === lot.contractTeamId && inRun.has(w.id));
    if (!members.length) continue;
    const days = await x.db.attendance.groupBy({ by: ["workerId"], where: { workerId: { in: members.map((m) => m.id) }, date: { gte: lot.startDate ?? from, lte: lot.doneDate! }, status: { in: ["present", "half"] } }, _count: true }) as any[];
    const parts = splitTeam(Number(lot.contractAmount), members.map((m) => ({ code: m.code, weight: days.length ? (days.find((d) => d.workerId === m.id)?._count ?? 0) : 1 })));
    members.forEach((m, i) => { if (parts[i]) lines.get(m.id)!.push({ kind: "team", label: `লট চুক্তি ${lot.code}`, amount: parts[i]!, ref: lot.id, how: `চুক্তি ${formatTaka(Number(lot.contractAmount))}, ওই লটের কাজের দিন অনুপাতে ভাগ` }); });
    lotIds.push(lot.id);
  }
  used.push(...fresh.filter((r) => r.lotId && contractLots.has(r.lotId) && (r.workerId ? inRun.has(r.workerId) : r.members?.some((m) => inRun.has(m.workerId)))).map((r) => r.id));

  /** ---- প্রতি শ্রমিকের স্লিপ ---- */
  const slips: any[] = [], cutUses: any[] = [];
  const holidaySet = new Set(holidays.map((h) => h.date));
  for (const w of workers) {
    const out = lines.get(w.id)!, a = att.get(w.id) ?? [], warnings: string[] = [];
    const start = w.joinDate > from ? w.joinDate : from, end = w.leaveDate && w.leaveDate < to ? w.leaveDate : to;
    const count = (s: string) => a.filter((r) => r.status === s && r.date >= start && r.date <= end).length;
    const sum = { present: count("present"), half: count("half"), absent: count("absent"), leave: count("leave"), late: a.filter((r) => r.lateMin > 0).length, otMin: a.reduce((s, r) => s + r.otMin, 0), workedMin: a.reduce((s, r) => s + r.workedMin, 0) };
    const st = struct.get(w.id) ?? [];
    const at = (d: string) => st.filter((s) => s.from <= d).at(-1) ?? st[0];
    // মেয়াদের মাঝে বেতন বদলালে ভাগ ভাগ করে
    const segs: { from: string; to: string; s: (typeof st)[number] }[] = [];
    for (const d of eachDay(start, end)) { const s = at(d); if (!s) break; const l = segs.at(-1); if (l && l.s.id === s.id && l.to.slice(0, 7) === d.slice(0, 7)) l.to = d; else segs.push({ from: d, to: d, s }); }
    const dayAmount = (pick: (s: (typeof st)[number]) => number, ok: (r: (typeof a)[number]) => number) => {
      const g = new Map<number, number>();
      for (const r of a) { if (r.date < start || r.date > end) continue; const s = at(r.date), k = s ? pick(s) : 0; const u = ok(r); if (k && u) g.set(k, (g.get(k) ?? 0) + u); }
      return [...g].map(([rate, units]) => ({ rate, units }));
    };
    if (["daily", "hourly", "monthly"].includes(w.wageType) || w.wageType === "mixed") {
      if (!st.length) warnings.push("no_wage");
      if (w.wageType === "daily") for (const g of dayAmount((s) => Number(s.dailyRate ?? 0), (r) => (["present", "leave", "holiday"].includes(r.status) ? 2 : r.status === "half" ? 1 : 0))) { const amount = mulDiv(g.rate, g.units, 2); out.push({ kind: "time", label: "দৈনিক মজুরি", amount, how: `${formatQty(g.units * 500)} দিন × ${formatTaka(g.rate)} = ${formatTaka(amount)}` }); }
      if (w.wageType === "hourly") for (const g of dayAmount((s) => Number(s.hourlyRate ?? 0), (r) => Math.max(0, r.workedMin - r.otMin))) { const amount = mulDiv(g.rate, g.units, 60); out.push({ kind: "time", label: "ঘণ্টার মজুরি", amount, how: `${formatQty(Math.round((g.units * 1000) / 60))} ঘণ্টা × ${formatTaka(g.rate)} = ${formatTaka(amount)}` }); }
      if (w.wageType === "monthly" || w.wageType === "mixed") {
        for (const g of segs) {
          const s = g.s, days = dayCount(g.from, g.to), dim = daysInMonth(g.from), full = days === dim;
          const parts = [["মূল মজুরি", s.basic], ["মহার্ঘ ভাতা", s.da], ["বাড়িভাড়া", s.houseRent], ["চিকিৎসা", s.medical], ["যাতায়াত", s.transport], ["খাদ্য", s.food]] as const;
          for (const [label, v] of parts) if (Number(v ?? 0)) { const amount = full ? Number(v) : mulDiv(Number(v), days, dim); out.push({ kind: label === "মূল মজুরি" ? "monthly" : "allowance", label, amount, how: full ? `পুরো মাস ${formatTaka(amount)}` : `${formatTaka(Number(v))} × ${formatQty(days * 1000)} ÷ ${formatQty(dim * 1000)} দিন = ${formatTaka(amount)}` }); }
          const missed = a.filter((r) => r.date >= g.from && r.date <= g.to).reduce((n, r) => n + (r.status === "absent" ? 2 : r.status === "half" ? 1 : 0), 0);
          const base = set.absenceBase === "basic" ? Number(s.basic ?? 0) : parts.reduce((t, [, v]) => t + Number(v ?? 0), 0);
          if (missed && base) { const cap = full ? base : mulDiv(base, days, dim), amount = Math.min(cap, mulDiv(base, missed, 60)); out.push({ kind: "absence", label: "অনুপস্থিতি", amount, how: `${formatQty(missed * 500)} দিন × (${formatTaka(base)} ÷ ৩০) = ${formatTaka(amount)}` }); }
        }
      }
    }
    if (sum.otMin) {
      const piece = w.wageType === "piece";
      const g = new Map<string, number>();
      for (const r of a) if (r.otMin) { const s = at(r.date); g.set(s?.id ?? "", (g.get(s?.id ?? "") ?? 0) + r.otMin); }
      for (const [id, m] of g) {
        const s = st.find((v) => v.id === id), basic = Number(s?.basic ?? 0), da = Number(s?.da ?? 0);
        if (!basic) { if (!piece || law.pieceOtMode !== "none") warnings.push("no_basic"); continue; }
        const amount = overtimePay({ basic, da, minutes: m, law, piece });
        if (amount) out.push({ kind: "overtime", label: "ওভারটাইম", amount, how: `(${formatTaka(basic)} + ${formatTaka(da)}) ÷ ${formatQty(law.otDivisor * 1000)} × ${formatQty((piece ? (law.pieceOtMode === "single" ? 100 : 200) : law.otMultiplierPct) * 10)} × ${formatQty(Math.round((m * 1000) / 60))} ঘণ্টা = ${formatTaka(amount)}` });
      }
    }
    const worked = sum.present + sum.half;
    if (set.attendanceBonus && worked && sum.absent <= set.attendanceBonusMaxAbsent && run.kind === "regular") out.push({ kind: "bonus", label: "হাজিরা বোনাস", amount: set.attendanceBonus, how: `অনুপস্থিত ${formatQty(sum.absent * 1000)} দিন, সীমা ${formatQty(set.attendanceBonusMaxAbsent * 1000)} দিন` });
    const basicNow = Number(at(end)?.basic ?? 0);
    for (const b of run.bonus as unknown as Bonus[]) {
      if (b.workerIds?.length && !b.workerIds.includes(w.id)) continue;
      if (b.kind === "festival") {
        if (addMonths(w.joinDate, law.festivalBonusMinMonths) > to) continue;
        if (!basicNow) { warnings.push("no_basic"); continue; }
        const amount = mulDiv(basicNow, Math.min(b.pct ?? 100, law.festivalBonusMaxPctOfBasic), 100);
        out.push({ kind: "bonus", label: b.label, amount, how: `মূল মজুরি ${formatTaka(basicNow)} × ${formatQty(Math.min(b.pct ?? 100, law.festivalBonusMaxPctOfBasic) * 1000)}%` });
      } else if (b.kind === "target") {
        const q = (solo.get(w.id) ?? []).filter((r) => r.date >= from && (!b.productId || r.productId === b.productId) && (!b.stepId || r.stepId === b.stepId)).reduce((s, r) => s + r.good, 0);
        if (q >= (b.targetM ?? Infinity)) out.push({ kind: "bonus", label: b.label, amount: b.amount ?? 0, how: `লক্ষ্য ${formatQty(b.targetM!)}, হয়েছে ${formatQty(q)}` });
      } else if (worked || (solo.get(w.id)?.length ?? 0)) out.push({ kind: "bonus", label: b.label, amount: b.amount ?? 0 });
    }
    const idleMin = idle.filter((i) => i.workerId === w.id).reduce((s, i) => s + i.minutes, 0);
    if (idleMin && set.idlePaisaPerHour) { const amount = mulDiv(set.idlePaisaPerHour, idleMin, 60); out.push({ kind: "idle", label: "বসে থাকার মজুরি", amount, how: `${formatQty(Math.round((idleMin * 1000) / 60))} ঘণ্টা × ${formatTaka(set.idlePaisaPerHour)}` }); }

    const isCut = (l: SlipLine) => ["absence", "fine", "damage", "other_cut", "pf"].includes(l.kind);
    const earnings = out.filter((l) => !isCut(l)), deductions = out.filter(isCut);
    const wageNow = earnings.filter((l) => !["correction", "late"].includes(l.kind)).reduce((s, l) => s + l.amount, 0);
    if (pf.on && w.pfMember && basicNow && wageNow > 0) { const part = segs.reduce((s, g) => s + mulDiv(Number(g.s.basic ?? 0), dayCount(g.from, g.to), daysInMonth(g.from)), 0), amount = mulDiv(part, pf.workerBp, 10_000); if (amount) deductions.push({ kind: "pf", label: "ভবিষ্য তহবিল", amount }); }
    let fineRoom = fineAllowed(wageNow, law), room = Math.max(0, (prior.get(w.id) ?? 0) + earnings.reduce((s, l) => s + l.amount, 0) - deductions.reduce((s, l) => s + l.amount, 0));
    for (const c of cuts.filter((v) => v.workerId === w.id)) {
      const amount = Math.min(Number(c.left), room, c.kind === "fine" ? fineRoom : Infinity);
      if (amount <= 0) { warnings.push("cut_postponed"); continue; }
      if (amount < Number(c.left)) warnings.push("cut_postponed");
      if (c.kind === "fine") fineRoom -= amount;
      room -= amount;
      deductions.push({ kind: c.kind as SlipLine["kind"], label: c.label, amount, ref: c.id, how: amount < Number(c.left) ? `সীমার কারণে এবার ${formatTaka(amount)}, বাকি ${formatTaka(Number(c.left) - amount)} পরের মেয়াদে` : (c.reason ?? undefined) });
      cutUses.push({ cutId: c.id, runId, amount });
    }
    const L: LoanInput[] = loans.filter((l) => l.workerId === w.id).map((l) => ({ id: l.id, balance: loanLeft.get(l.id) ?? 0, instalment: Number(l.instalment), paused: !!l.pausedRunFrom && l.pausedRunFrom <= to && (!l.pausedRunTo || l.pausedRunTo >= from) }));
    const r = computeSlip({ earnings, deductions, priorBalance: prior.get(w.id) ?? 0, loans: L, law });
    if (!earnings.length && !deductions.length && !r.priorBalance && !r.loanCuts.length && !worked) continue;
    if (r.postponed) warnings.push("instalment_limited");
    if (r.carry) warnings.push("carry");
    const before = previous.get(w.id) ?? null;
    if (before && (r.gross > before * 1.5 || r.gross < before * 0.5)) warnings.push("changed");
    const min = minWages.filter((m) => m.sector === raw.minimumSector && m.grade === (w.grade ?? "")).at(-1);
    if (min && worked) { const need = eachDay(start, end).reduce((s, d) => s + Number(min.monthly) / daysInMonth(d), 0); const attended = eachDay(start, end).filter((d) => !set.weekly.includes(weekday(d)) && !holidaySet.has(d)).length; if (wageNow < Math.floor((need * Math.min(worked + sum.leave, attended)) / Math.max(1, attended))) warnings.push("below_minimum"); }
    slips.push({ runId, workerId: w.id, worker: { code: w.code, name: w.name, nameEn: w.nameEn, designation: w.designation, grade: w.grade, wageType: w.wageType, payMethod: w.payMethod, payNumber: w.payNumberEnc ? "•••" + open(w.payNumberEnc)!.slice(-3) : null, unitId: w.unitId, teamId: w.teamId }, lines: [...earnings, ...deductions], gross: r.gross, cuts: r.cuts, prior: r.priorBalance, loanCut: r.loanCuts.reduce((s, l) => s + l.amount, 0), loans: r.loanCuts, net: r.net, carry: r.carry, attendance: sum, warnings: [...new Set(warnings)], previous: before });
  }
  for (let i = 0; i < slips.length; i += 200) await x.db.wageSlip.createMany({ data: slips.slice(i, i + 200) });
  if (used.length) await x.db.$executeRaw`UPDATE "WorkEntry" SET "status" = 'in_wage', "runId" = ${runId}::uuid WHERE "factoryId" = current_factory() AND "id" = ANY(${used}::uuid[])`;
  await x.db.idleTime.updateMany({ where: { id: { in: idle.filter((i) => inRun.has(i.workerId)).map((i) => i.id) } }, data: { runId } });
  await x.db.attendance.updateMany({ where: { date: { gte: from, lte: to }, workerId: { in: [...inRun] } }, data: { runId } });
  const allHolidays = new Set((await x.db.holiday.findMany({ where: { date: { gte: to } } })).map((h) => h.date));
  const total = slips.reduce((s, v) => s + v.net, 0);
  await x.db.wageRun.update({ where: { id: runId }, data: { total, lateLots: lotIds, law: { law, wage: set, pf } as any, payBy: addWorkingDays(to, law.payDeadlineDays, { weekly: set.weekly, holidays: allHolidays }), options: { cutUses, unpriced: unpriced.length } } });
  return { slips: slips.length, total, unpriced: unpriced.length };
}
export function checkPeriod(cycle: string, from: string, to: string) {
  const days = dayCount(from, to);
  if (days < 1) throw bad("শেষ তারিখ শুরুর পরে দিন।", "The end date must be after the start.");
  if (days > { weekly: 7, half: 16, monthly: 31 }[cycle]!) throw bad("মেয়াদ বেশি লম্বা। সপ্তাহে ৭, ১৫ দিনে ১৬, মাসে ৩১ দিন পর্যন্ত।", "The period is too long for this cycle.");
}
export type { RateCard, WageSettings, LawSettings };
export { amountOf };
