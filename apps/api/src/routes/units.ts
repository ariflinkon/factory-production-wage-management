/** একাধিক ইউনিট: তালিকা, শ্রমিক বদলি (তারিখসহ) */
import { z } from "zod";
import { bad, conflict, notFound, route, zDate, zId, type Ctx } from "../lib/http.ts";
import { moveUnit } from "../lib/units.ts";

route("get", "/api/units/overview", { perm: "worker.write", feature: "units" }, async (x) => {
  const [units, workers, lots, teams, moves] = await Promise.all([x.db.unit.findMany({ orderBy: { createdAt: "asc" } }), x.db.worker.findMany({ where: { status: "active" }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true, unitId: true, teamId: true } }), x.db.lot.findMany({ where: { status: { in: ["created", "running", "paused"] } }, select: { unitId: true } }), x.db.team.findMany({ where: { active: true } }), x.db.transfer.findMany({ orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 50 })]);
  const un = new Map(units.map((u) => [u.id, u.name])), wn = new Map((await x.db.worker.findMany({ where: { id: { in: moves.map((m) => m.workerId) } }, select: { id: true, name: true, code: true } })).map((w) => [w.id, w]));
  return {
    units: units.map((u) => ({ ...u, workers: workers.filter((w) => w.unitId === u.id).length, lots: lots.filter((l) => l.unitId === u.id).length })),
    none: { workers: workers.filter((w) => !w.unitId).length, lots: lots.filter((l) => !l.unitId).length }, workers, teams: teams.map((t) => ({ id: t.id, name: t.name, unitId: t.unitId })),
    moves: moves.map((m) => ({ id: m.id, date: m.date, note: m.note, worker: wn.get(m.workerId)?.name, code: wn.get(m.workerId)?.code, from: m.fromUnitId ? un.get(m.fromUnitId) : null, to: m.toUnitId ? un.get(m.toUnitId) : null })),
  };
});
route("post", "/api/transfers", { perm: "worker.write", feature: "units", body: z.object({ workerIds: z.array(zId).min(1, "শ্রমিক বাছুন।").max(200), toUnitId: zId, teamId: zId.nullish(), date: zDate, note: z.string().trim().max(200).nullish() }) }, async (x: Ctx<any>) => {
  const b = x.body, to = await x.db.unit.findUnique({ where: { id: b.toUnitId } }); if (!to) throw notFound(); if (!to.active) throw conflict("এই ইউনিট বন্ধ আছে।", "This unit is closed.");
  if (b.date > x.today) throw bad("আগামী তারিখে বদলি লেখা যায় না।", "The transfer date cannot be in the future.");
  const team = b.teamId ? await x.db.team.findUnique({ where: { id: b.teamId } }) : null; if (b.teamId && !team) throw notFound();
  if (team?.unitId && team.unitId !== to.id) throw bad(`"${team.name}" দলটি অন্য ইউনিটের। এই ইউনিটের দল বাছুন।`, "That team belongs to another unit.");
  const workers = await x.db.worker.findMany({ where: { id: { in: b.workerIds } } }); if (workers.length !== new Set(b.workerIds).size) throw notFound();
  const old = new Map((await x.db.team.findMany()).map((t) => [t.id, t])); let moved = 0;
  for (const w of workers) {
    if (w.unitId === to.id) continue;
    if (b.date < w.joinDate) throw bad(`${w.name}-এর কাজে যোগ দেওয়ার আগের তারিখ দেওয়া যায় না।`, "The date is before the worker joined.");
    await moveUnit(x, w, to.id, b.date, b.note);
    // আগের ইউনিটের দলে থেকে গেলে আগের সুপারভাইজার তাকে দেখতেন
    const teamId = team?.id ?? (w.teamId && old.get(w.teamId)?.unitId && old.get(w.teamId)!.unitId !== to.id ? null : w.teamId);
    await x.db.worker.update({ where: { id: w.id }, data: { unitId: to.id, teamId } }); await x.audit("transfer", "Worker", w.id, { unitId: w.unitId, teamId: w.teamId }, { unitId: to.id, teamId, date: b.date }); moved++;
  }
  if (!moved) throw conflict("বাছা শ্রমিকেরা আগে থেকেই এই ইউনিটে।", "They are already in this unit.");
  return { moved };
});
