import { z } from "zod";
import { addDays, ageOn, hoursWarnings, minutes, overlapsNight, weekStartOf } from "@k/core";
import { bad, Fail, notFound, zDate, zId, type Ctx } from "./http.ts";
import { settingsOf } from "./setup.ts";
import { openPeriod } from "./ledger.ts";
import { notify } from "./notify.ts";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "সময় ০৮:০০ এভাবে দিন।");
export const zAttendance = z.object({ workerId: zId, date: zDate, status: z.enum(["present", "half", "absent", "leave", "holiday"]), shiftId: zId.nullish(), inTime: time.nullish(), outTime: time.nullish(), lateMin: z.number().int().min(0).max(720).default(0), otMin: z.number().int().min(0).max(720).default(0), workedMin: z.number().int().min(0).max(1440).nullish(), confirm: z.boolean().default(false) });
export type AttendanceIn = z.infer<typeof zAttendance>;

export function workedMinutes(shift: { start: string; end: string; breakMin: number } | null, status: string, late: number, ot: number, normal: number) {
  if (!["present", "half"].includes(status)) return 0;
  const span = shift ? ((minutes(shift.end) - minutes(shift.start) + 1440) % 1440) - shift.breakMin : normal;
  return Math.max(0, (status === "half" ? Math.round(span / 2) : span) - late) + ot;
}
export async function applyAttendance(x: Ctx, b: AttendanceIn, meta: { offline: boolean; deviceAt?: Date; clockSkew?: boolean; source?: string }) {
  if (!x.scope("attendance.write")) x.need("attendance.write");
  const w = await x.db.worker.findUnique({ where: { id: b.workerId } });
  if (!w) throw notFound();
  if (x.scope("attendance.write") === "team" && (!w.teamId || !x.me.teamIds.includes(w.teamId))) throw new Fail(403, "NOT_YOUR_TEAM", "এই শ্রমিক আপনার দলের নয়।", "This worker is not in your team.");
  if (b.date > x.today) throw bad("সামনের তারিখের হাজিরা দেওয়া যায় না।", "Attendance cannot be set for a future date.");
  if (b.date < w.joinDate || (w.leaveDate && b.date > w.leaveDate)) throw bad(`এই তারিখে ${w.name} কাজে ছিলেন না।`, "This worker was not employed on that date.");
  await openPeriod(x, b.date);
  await x.db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${b.workerId + b.date}, 1)) IS NULL AS ok`;
  const { law } = await settingsOf(x.db, x.me.factoryId);
  const old = await x.db.attendance.findFirst({ where: { workerId: b.workerId, date: b.date } });
  if (old?.runId) {
    const run = await x.db.wageRun.findUnique({ where: { id: old.runId } });
    if (run && !["draft", "checked", "cancelled"].includes(run.status)) throw new Fail(423, "WAGE_LOCKED", "এই দিনের মজুরি চূড়ান্ত। পার্থক্য থাকলে মজুরি পেজে 'যোগ বা কর্তন' দিন।", "Wages for this day are final. Add an adjustment instead.");
  }
  const shiftId = b.shiftId ?? old?.shiftId ?? w.shiftId;
  const shift = shiftId ? await x.db.shift.findUnique({ where: { id: shiftId } }) : null;
  const worked = b.workedMin ?? workedMinutes(shift, b.status, b.lateMin, b.otMin, law.dayMinutes);
  const next = { status: b.status, shiftId, inTime: b.inTime ?? null, outTime: b.outTime ?? null, lateMin: b.lateMin, otMin: b.otMin, workedMin: worked };
  const event = (applied: boolean) => x.db.attendanceEvent.create({ data: { workerId: w.id, date: b.date, data: next, deviceId: x.me.deviceId, deviceAt: meta.deviceAt, clockSkew: !!meta.clockSkew, by: x.me.memberId, applied } as any });
  // দুই ফোনে আলাদা লেখা: অন্য ফোনের লেখা চাপা না দিয়ে ম্যানেজার বাছেন
  if (old && meta.offline && old.source !== "leave" && (old.status !== b.status || old.otMin !== b.otMin || old.lateMin !== b.lateMin)) {
    const prev = await x.db.attendanceEvent.findFirst({ where: { workerId: w.id, date: b.date, applied: true }, orderBy: { receivedAt: "desc" } });
    if (prev && prev.deviceId !== x.me.deviceId) {
      await event(false);
      await x.db.attendance.update({ where: { id: old.id }, data: { conflict: true } });
      await x.db.reviewItem.create({ data: { kind: "ATTENDANCE", refType: "Attendance", refId: old.id, data: { workerId: w.id, name: w.name, date: b.date, current: { status: old.status, lateMin: old.lateMin, otMin: old.otMin }, incoming: { ...next, by: x.me.name } } } as any });
      await notify(x, ["owner", "manager"], "review", "হাজিরা দুই রকম", `${w.name}, ${b.date}`, "/work?tab=review");
      return { conflict: true };
    }
  }
  const warnings: string[] = [];
  if (["present", "half"].includes(b.status)) {
    const from = weekStartOf(b.date, 6);
    const week = await x.db.attendance.aggregate({ where: { workerId: w.id, date: { gte: from, lte: addDays(from, 6), not: b.date } }, _sum: { workedMin: true } });
    warnings.push(...hoursWarnings({ dayMinutes: worked, weekMinutes: Number(week._sum.workedMin ?? 0) + worked, adolescent: !!w.birthDate && ageOn(w.birthDate, b.date) < law.adultAge, law }));
    if (w.gender === "f" && !w.nightConsent && shift && overlapsNight(shift.start, shift.end, law)) warnings.push("night_consent");
  }
  await x.db.attendance.upsert({ where: { factoryId_workerId_date: { factoryId: x.me.factoryId, workerId: w.id, date: b.date } }, create: { workerId: w.id, date: b.date, ...next, source: meta.source ?? x.me.client, by: x.me.memberId } as any, update: { ...next, source: meta.source ?? x.me.client, by: x.me.memberId, conflict: false } });
  await event(true);
  if (old && (old.status !== b.status || old.otMin !== b.otMin)) await x.audit("update", "Attendance", w.id, { date: b.date, status: old.status, otMin: old.otMin }, { status: b.status, otMin: b.otMin });
  return { ok: true, warnings };
}
