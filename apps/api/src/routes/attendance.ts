import { z } from "zod";
import { addDays, shiftDate, minutes, isDate, toLatin } from "@k/core";
import { bad, Fail, route, zDate, zId } from "../lib/http.ts";
import { applyAttendance, zAttendance } from "../lib/attendance.ts";
import { settingsOf } from "../lib/setup.ts";
import { teamWhere } from "./workers.ts";

route("get", "/api/attendance", { perm: "attendance.read", q: z.object({ from: zDate, to: zDate }) }, async (x) => {
  if (x.q.to > addDays(x.q.from, 40)) throw bad("একবারে ৪০ দিনের বেশি দেখা যায় না।", "At most 40 days at a time.");
  const workers = await x.db.worker.findMany({ where: { ...teamWhere(x, "attendance.read"), joinDate: { lte: x.q.to }, OR: [{ leaveDate: null }, { leaveDate: { gte: x.q.from } }] }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true, teamId: true, unitId: true, shiftId: true, joinDate: true, leaveDate: true } });
  const rows = await x.db.attendance.findMany({ where: { date: { gte: x.q.from, lte: x.q.to }, workerId: { in: workers.map((w) => w.id) } }, select: { workerId: true, date: true, status: true, lateMin: true, otMin: true, workedMin: true, shiftId: true, inTime: true, outTime: true, conflict: true } });
  const { wage } = await settingsOf(x.db, x.me.factoryId);
  return { workers, rows, holidays: await x.db.holiday.findMany({ where: { date: { gte: x.q.from, lte: x.q.to } } }), weekly: wage.weekly, today: x.today };
});
route("post", "/api/attendance", { perm: "attendance.write", body: z.object({ rows: z.array(zAttendance).min(1).max(400) }), timeout: 60_000 }, async (x) => {
  const warnings: { workerId: string; codes: string[] }[] = [];
  for (const r of x.body.rows) { const o = await applyAttendance(x, r, { offline: false }); if ("warnings" in o && o.warnings?.length) warnings.push({ workerId: r.workerId, codes: o.warnings }); }
  return { saved: x.body.rows.length, warnings };
});
/** QR কার্ড: প্রথমবার ঢোকা, পরেরবার বের হওয়া। রাতের শিফট শুরুর তারিখে। */
route("post", "/api/attendance/scan", { perm: "attendance.write", body: z.object({ code: z.string().max(80), time: z.string().regex(/^\d{2}:\d{2}$/).optional(), date: zDate.optional() }) }, async (x) => {
  const code = x.body.code.replace(/^KW:/, "");
  const w = await x.db.worker.findFirst({ where: { OR: [{ code }, ...(/^[0-9a-f-]{36}$/.test(code) ? [{ id: code }] : [])], status: "active" } });
  if (!w) throw new Fail(404, "NO_WORKER", "এই কার্ডের শ্রমিক পাওয়া যায়নি।", "No worker has this card.");
  const shift = w.shiftId ? await x.db.shift.findUnique({ where: { id: w.shiftId } }) : null;
  const now = new Date(x.now + 6 * 3_600_000).toISOString(), time = x.body.time ?? now.slice(11, 16), date = shiftDate(x.body.date ?? now.slice(0, 10), time, shift);
  const old = await x.db.attendance.findFirst({ where: { workerId: w.id, date } });
  if (old?.inTime && Math.abs(minutes(time) - minutes(old.inTime)) < 5) return { name: w.name, date, kind: "in", time: old.inTime };
  const { wage } = await settingsOf(x.db, x.me.factoryId);
  const p = punches([...(old?.inTime ? [old.inTime] : []), time], shift, wage.lateGraceMin);
  await applyAttendance(x, { workerId: w.id, date, confirm: true, ...p }, { offline: false, source: "qr" });
  return { name: w.name, date, kind: old?.inTime ? "out" : "in", time };
});
export function punches(times: string[], shift: { start: string; end: string; breakMin: number } | null, grace: number) {
  const rel = (t: string) => { const d = minutes(t) - minutes(shift?.start ?? "00:00"); return shift && d < -240 ? d + 1440 : d; };
  const s = [...times].sort((a, b) => rel(a) - rel(b)), inTime = s[0]!, outTime = s.length > 1 ? s.at(-1)! : null;
  if (!shift) return { status: "present" as const, inTime, outTime, lateMin: 0, otMin: 0 };
  const span = (minutes(shift.end) - minutes(shift.start) + 1440) % 1440, late = rel(inTime), out = outTime ? rel(outTime) : span;
  const half = outTime !== null && out - Math.max(0, late) < span * 0.6;
  return { status: half ? ("half" as const) : ("present" as const), inTime, outTime, lateMin: !half && late > grace ? late : 0, otMin: Math.floor(Math.max(0, out - span) / 30) * 30 };
}
/** বায়োমেট্রিক মেশিনের ফাইল: শুধু আইডি ও সময় পড়া হয়, আর কিছু রাখা হয় না */
export function readPunchFile(text: string): { rows: { code: string; date: string; time: string }[]; bad: number[] } {
  const rows: { code: string; date: string; time: string }[] = [], wrong: number[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const l = toLatin(raw).trim();
    if (!l) return;
    const t = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})[ T,\t]+(\d{1,2}):(\d{2})/.exec(l) ?? null;
    const t2 = t ? null : /(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})[ T,\t]+(\d{1,2}):(\d{2})/.exec(l);
    const p = (s: string) => s.padStart(2, "0");
    const date = t ? `${t[1]}-${p(t[2]!)}-${p(t[3]!)}` : t2 ? `${t2[3]}-${p(t2[2]!)}-${p(t2[1]!)}` : "";
    const code = l.slice(0, (t ?? t2)?.index ?? 0).split(/[\t,; ]+/).filter(Boolean)[0];
    const time = t ? `${p(t[4]!)}:${t[5]}` : t2 ? `${p(t2[4]!)}:${t2[5]}` : "";
    if (!code || !isDate(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) { if (i > 0 || /\d{4}/.test(l)) wrong.push(i + 1); return; }
    rows.push({ code, date, time });
  });
  return { rows, bad: wrong };
}
route("post", "/api/attendance/biometric", { perm: "attendance.write", body: z.object({ text: z.string().max(5_000_000), save: z.boolean().default(false) }), timeout: 120_000 }, async (x) => {
  const f = readPunchFile(x.body.text);
  const [workers, shifts, set] = await Promise.all([x.db.worker.findMany({ where: { status: "active", ...teamWhere(x, "attendance.write") } }), x.db.shift.findMany(), settingsOf(x.db, x.me.factoryId)]);
  const norm = (c: string) => c.replace(/^0+(?=.)/, "").toUpperCase();
  const by = new Map(workers.map((w) => [norm(w.code), w])), unknown = new Set<string>(), days = new Map<string, { w: (typeof workers)[number]; date: string; times: string[] }>();
  for (const r of f.rows) {
    const w = by.get(norm(r.code));
    if (!w) { unknown.add(r.code); continue; }
    const date = shiftDate(r.date, r.time, shifts.find((s) => s.id === w.shiftId) ?? null), k = w.id + date;
    (days.get(k) ?? days.set(k, { w, date, times: [] }).get(k)!).times.push(r.time);
  }
  const list = [...days.values()].map((d) => ({ workerId: d.w.id, name: d.w.name, date: d.date, ...punches(d.times, shifts.find((s) => s.id === d.w.shiftId) ?? null, set.wage.lateGraceMin) }));
  const failed: { name: string; date: string; why: string }[] = [];
  if (x.body.save) for (const r of list) { try { await applyAttendance(x, { ...r, confirm: true }, { offline: false, source: "biometric" }); } catch (e) { if (!(e instanceof Fail)) throw e; failed.push({ name: r.name, date: r.date, why: e.bn }); } }
  return { days: list.slice(0, 500), count: list.length, unknown: [...unknown], badLines: f.bad.slice(0, 50), failed, saved: x.body.save ? list.length - failed.length : 0 };
});
route("put", "/api/workers/:id/shift", { perm: "worker.write", body: z.object({ shiftId: zId }) }, async (x) => { await x.db.worker.update({ where: { id: x.p.id! }, data: { shiftId: x.body.shiftId } }); });
