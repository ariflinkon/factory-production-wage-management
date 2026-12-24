import { z } from "zod";
import { addDays, amountOf, daysBetween, formatQty, mulDiv } from "@k/core";
import { bad, conflict, notFound, route, zDate, zId, zMoney, zQty, type Ctx } from "../lib/http.ts";
import { decodeUpload, saveFile } from "../lib/files.ts";
import { openPeriod, post } from "../lib/ledger.ts";
import { spend } from "../lib/money.ts";
import { getLot, lockLot } from "../lib/lots.ts";
import { returnValue, takeOut } from "../lib/stock.ts";
import { previousStep, stepTotals } from "../lib/work.ts";
import { estimateWage } from "./overview.ts";

const LIVE = { notIn: ["review", "returned", "corrected"] };
const names = async (x: Ctx) => { const [a, b, c, d] = await Promise.all([x.db.party.findMany({ select: { id: true, name: true } }), x.db.lot.findMany({ select: { id: true, code: true, productId: true } }), x.db.step.findMany({ select: { id: true, name: true } }), x.db.product.findMany({ select: { id: true, name: true, unit: true } })]); return { party: (id: string | null) => a.find((v) => v.id === id)?.name, lot: (id: string | null) => b.find((v) => v.id === id), step: (id: string | null) => c.find((v) => v.id === id)?.name, product: (id?: string) => d.find((v) => v.id === id) }; };

/** ---------- বাইরের কারিগর ---------- */
route("get", "/api/sub", { perm: "production.read", q: z.object({ all: z.string().optional() }) }, async (x) => {
  const list = await x.db.subJob.findMany({ where: x.q.all ? { status: "closed" } : { status: { not: "closed" } }, orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }], take: 200 }), n = await names(x), money = x.can("sales.read");
  const mats = new Map((await x.db.material.findMany({ select: { id: true, name: true, unit: true } })).map((m) => [m.id, m]));
  return list.map(({ rateE4, billed, ...j }) => ({ ...j, party: n.party(j.partyId), lot: n.lot(j.lotId)?.code, product: n.product(n.lot(j.lotId)?.productId)?.name, unit: n.product(n.lot(j.lotId)?.productId)?.unit, step: n.step(j.stepId), leftM: Number(j.qtyM) - Number(j.goodM) - Number(j.rejectM) - Number(j.lostM), late: !!j.dueDate && j.dueDate < x.today && j.status !== "closed", materials: (j.materials as any[]).map((m) => ({ ...m, name: mats.get(m.materialId)?.name, unit: mats.get(m.materialId)?.unit })), ...(money ? { rateE4, billed } : {}) }));
});
route("post", "/api/sub", { perm: "production.write", feature: "production", body: z.object({ id: zId, partyId: zId, lotId: zId, stepId: zId, qtyM: zQty.min(1, "কত পিস পাঠাচ্ছেন লিখুন।"), rateE4: z.number().int().min(0).max(1e10), date: zDate, dueDate: zDate.nullish(), warehouseId: zId.nullish(), materials: z.array(z.object({ materialId: zId, qtyM: zQty.min(1) })).max(30).default([]) }) }, async (x) => {
  const { warehouseId, materials, ...b } = x.body; if (await x.db.subJob.count({ where: { id: b.id } })) return { id: b.id, again: true };
  if (b.date > x.today) throw bad("সামনের তারিখে পাঠানো লেখা যায় না।", "The date is in the future."); await openPeriod(x, b.date);
  await lockLot(x, b.lotId); const l = await getLot(x, b.lotId), p = await x.db.party.findUnique({ where: { id: b.partyId } }); if (!p) throw notFound();
  if (["done", "cancelled"].includes(l.status)) throw conflict("এই লট শেষ।", "This lot is finished.");
  if (!(await x.db.productStep.count({ where: { productId: l.productId, stepId: b.stepId } }))) throw bad("এই পণ্যে এই ধাপ নেই।", "This product does not have this step.");
  const prev = await previousStep(x.db, l.productId, b.stepId), used = (await stepTotals(x.db, l.id, b.stepId)).used, room = (prev ? (await stepTotals(x.db, l.id, prev)).good : Number(l.qtyM)) - used;
  if (b.qtyM > room) throw conflict(`পাঠানোর মতো তৈরি আছে ${formatQty(Math.max(0, room))}টি। এর বেশি পাঠানো যাবে না।`, "More than the pieces ready to send.", "OVER_PREVIOUS");
  if (materials.length && !warehouseId) throw bad("কোন গুদাম থেকে মাল যাচ্ছে বাছুন।", "Choose the store.");
  await x.db.subJob.create({ data: { ...b, materials } as any });
  for (const m of materials) await takeOut(x, { ...m, warehouseId: warehouseId!, date: b.date, kind: "sub_out", lotId: l.id, partyId: b.partyId, refId: b.id });
  if (l.status === "created") await x.db.lot.update({ where: { id: l.id }, data: { status: "running", startDate: l.startDate ?? b.date, statusAt: new Date() } });
  await x.audit("create", "SubJob", b.id, null, x.body); return { id: b.id };
});
/** ফেরত: বিল শুধু ভালো পিসে। দুবার round এড়াতে মোট ভালো পিসের বিল থেকে আগে ধরা বিল বাদ যায়। */
route("post", "/api/sub/:id/return", { perm: "production.write", feature: "production", body: z.object({ date: zDate, goodM: zQty, rejectM: zQty.default(0), lostM: zQty.default(0), deduct: zMoney.default(0), warehouseId: zId.nullish(), materials: z.array(z.object({ materialId: zId, qtyM: zQty.min(1) })).max(30).default([]) }) }, async (x) => {
  const b = x.body, first = await x.db.subJob.findUnique({ where: { id: x.p.id! } }); if (!first) throw notFound();
  await lockLot(x, first.lotId); const j = await x.db.subJob.findUniqueOrThrow({ where: { id: first.id } });
  if (b.date > x.today || b.date < j.date) throw bad("ফেরতের তারিখ পাঠানোর তারিখ থেকে আজকের মধ্যে দিন।", "The date must be between sending and today."); await openPeriod(x, b.date);
  const left = Number(j.qtyM) - Number(j.goodM) - Number(j.rejectM) - Number(j.lostM), now = b.goodM + b.rejectM + b.lostM;
  if (!now && !b.materials.length) throw bad("কত পিস ফেরত এল লিখুন।", "Enter how many came back.");
  if (now > left) throw bad(`বাইরে আছে ${formatQty(left)}টি। এর বেশি ফেরত লেখা যাবে না।`, "More than what is outside.", "OVER_RETURN");
  const due = amountOf(Number(j.goodM) + b.goodM, j.rateE4), bill = due - Number(j.billed);
  if (b.deduct > bill) throw bad("কাটার অঙ্ক এই বিলের চেয়ে বেশি।", "The deduction is more than this bill.");
  const r = await x.db.subReturn.create({ data: { jobId: j.id, date: b.date, goodM: b.goodM, rejectM: b.rejectM, lostM: b.lostM, by: x.me.memberId } as any }), note = `${formatQty(b.goodM)} পিস ফেরত`;
  await x.db.subJob.update({ where: { id: j.id }, data: { goodM: { increment: b.goodM }, rejectM: { increment: b.rejectM }, lostM: { increment: b.lostM }, billed: { increment: bill }, status: now === left ? "closed" : "part" } });
  const p = { book: "party" as const, subjectId: j.partyId, date: b.date, refType: "SubReturn", refId: r.id, note };
  await post(x.db, x.me.memberId, [{ ...p, amount: -bill, kind: "sub_bill" }, { ...p, amount: b.deduct, kind: "sub_cut", note: "ঘাটতি বা নষ্টের জন্য কাটা" }]);
  for (const m of b.materials) {
    if (!b.warehouseId) throw bad("কোন গুদামে মাল উঠবে বাছুন।", "Choose the store.");
    const s = await x.db.stockMove.aggregate({ where: { refId: j.id, materialId: m.materialId }, _sum: { qtyM: true, value: true } }), out = { qtyM: -Number(s._sum.qtyM ?? 0), value: -Number(s._sum.value ?? 0) };
    if (m.qtyM > out.qtyM) throw bad(`তাঁর কাছে মাল আছে ${formatQty(Math.max(0, out.qtyM))}। এর বেশি ফেরত নয়।`, "More material than was sent.");
    await x.db.stockMove.create({ data: { materialId: m.materialId, warehouseId: b.warehouseId, date: b.date, kind: "sub_back", qtyM: m.qtyM, value: returnValue(out, m.qtyM), lotId: j.lotId, partyId: j.partyId, refId: j.id, by: x.me.memberId } as any });
  }
  await x.audit("return", "SubJob", j.id, null, b); return { bill: x.can("sales.read") ? bill - b.deduct : undefined, closed: now === left };
});

/** ---------- মান যাচাই ---------- */
const zRange = z.object({ from: zDate, to: zDate });
route("get", "/api/quality", { perm: ["work.read"], q: zRange }, async (x) => {
  const team = x.scope("work.read") === "team", ws = await x.db.worker.findMany({ where: team ? { teamId: { in: x.me.teamIds } } : {}, select: { id: true, name: true, code: true } }), wn = new Map(ws.map((w) => [w.id, w]));
  const where: any = { date: { gte: x.q.from, lte: x.q.to } }, g = await x.db.workEntry.groupBy({ by: ["stepId", "workerId", "productId", "rejectReason"], where: { ...where, status: LIVE, ...(team ? { workerId: { in: ws.map((w) => w.id) } } : {}) }, _sum: { goodM: true, rejectM: true, repairM: true } }) as any[];
  const n = await names(x), roll = (key: (r: any) => string | null, name: (k: string) => string | undefined) => [...Map.groupBy(g.filter((r) => key(r)), (r) => key(r)!)].map(([k, a]) => { const s = (f: string) => a.reduce((t, r) => t + Number(r._sum[f] ?? 0), 0), goodM = s("goodM"), rejectM = s("rejectM"); return { id: k, name: name(k), goodM, rejectM, repairM: s("repairM"), bp: goodM + rejectM > 0 ? mulDiv(rejectM, 10_000, goodM + rejectM) : 0 }; }).sort((a, b) => b.bp - a.bp);
  const notes = await x.db.qualityNote.findMany({ where: { ...where, ...(team ? { OR: [{ workerId: { in: ws.map((w) => w.id) } }, { workerId: null }] } : {}) }, orderBy: { date: "desc" }, take: 200 });
  return { steps: roll((r) => r.stepId, (k) => n.step(k)), workers: roll((r) => r.workerId, (k) => wn.get(k)?.name), products: roll((r) => r.productId, (k) => n.product(k)?.name), reasons: roll((r) => (Number(r._sum.rejectM) ? r.rejectReason : null), (k) => k).map((r) => ({ id: r.id, rejectM: r.rejectM })).sort((a, b) => b.rejectM - a.rejectM), repairCost: notes.reduce((s, q) => s + Number(q.repairCost), 0), notes: notes.map((q) => ({ ...q, lot: n.lot(q.lotId)?.code, step: n.step(q.stepId), worker: wn.get(q.workerId ?? "")?.name })) };
});
route("post", "/api/quality", { perm: ["work.approve"], feature: "production", body: z.object({ date: zDate, lotId: zId.nullish(), stepId: zId.nullish(), workerId: zId.nullish(), reason: z.string().trim().min(1, "কী সমস্যা লিখুন।").max(120), qtyM: zQty.min(1, "কত পিস লিখুন।"), repairCost: zMoney.default(0), note: z.string().max(300).nullish(), photo: z.string().optional() }) }, async (x) => {
  const { photo, ...b } = x.body; if (b.date > x.today) throw bad("সামনের তারিখ দেওয়া যায় না।", "The date is in the future.");
  if (b.workerId && x.scope("work.approve") === "team") { const w = await x.db.worker.findUnique({ where: { id: b.workerId } }); if (!w?.teamId || !x.me.teamIds.includes(w.teamId)) throw notFound(); }
  const q = await x.db.qualityNote.create({ data: b as any });
  if (photo) await x.db.qualityNote.update({ where: { id: q.id }, data: { photoFile: (await saveFile(x.db, x.me.factoryId, decodeUpload(photo), "quality", q.id, x.me.memberId)).id } });
  await x.audit("create", "QualityNote", q.id, null, b); return { id: q.id };
});

/** ---------- মেশিন, লোডশেডিং, জেনারেটর ---------- */
/** মিনিটপ্রতি আনুমানিক ক্ষতি: গত ৭ দিনের মজুরি ÷ ওই কয়দিনের কাজের মিনিট। শুধু ধারণা, খরচ বা মজুরিতে যায় না। */
export async function lossPerHour(x: Ctx) {
  const from = addDays(x.today, -7), to = addDays(x.today, -1), days = (await x.db.attendance.findMany({ where: { date: { gte: from, lte: to }, status: { in: ["present", "half"] } }, distinct: ["date"], select: { date: true } })).length; if (!days) return 0;
  const s = await x.db.shift.findFirst({ where: { active: true }, orderBy: { createdAt: "asc" } }), m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)), min = s ? Math.max(60, ((m(s.end) - m(s.start) + 1440) % 1440) - s.breakMin) : 480;
  return mulDiv((await estimateWage(x, from, to)).total, 60, days * min);
}
const zMachine = z.object({ name: z.string().trim().min(1, "মেশিনের নাম লিখুন।").max(80), code: z.string().trim().min(1, "একটি কোড দিন।").max(20), unitId: zId.nullish(), serviceEveryDays: z.number().int().min(1).max(3650).nullish(), lastService: zDate.nullish(), active: z.boolean().default(true) });
const serviceOf = (m: { serviceEveryDays: number | null; lastService: string | null }, today: string) => { if (!m.serviceEveryDays || !m.lastService) return null; const next = addDays(m.lastService, m.serviceEveryDays); return { next, daysLeft: daysBetween(today, next) }; };
route("get", "/api/machines", { perm: "production.read" }, async (x) => {
  const list = await x.db.machine.findMany({ where: { active: true }, orderBy: { code: "asc" } }), since = addDays(x.today, -30), logs = await x.db.machineLog.findMany({ where: { date: { gte: since } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }] }), money = x.can("sales.read");
  const last = new Map<string, any>(); for (const l of await x.db.machineLog.findMany({ where: { kind: { in: ["breakdown", "fixed"] }, machineId: { in: list.map((m) => m.id) } }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] })) last.set(l.machineId!, l);
  const sum = (a: any[], k: string) => a.reduce((s, l) => s + Number(l[k]), 0), power = logs.filter((l) => l.kind === "loadshedding"), gen = logs.filter((l) => l.kind === "generator");
  return { machines: list.map((m) => { const own = logs.filter((l) => l.machineId === m.id); return { ...m, service: serviceOf(m, x.today), broken: last.get(m.id)?.kind === "breakdown", stopMin: sum(own.filter((l) => ["breakdown", "fixed"].includes(l.kind)), "minutes"), ...(money ? { cost: sum(own, "cost") } : {}) }; }),
    logs: logs.slice(0, 150).map((l) => { const m = list.find((v) => v.id === l.machineId), { cost, loss, ...r } = l; return { ...r, machine: m?.name, ...(money ? { cost, loss } : {}) }; }), powerMin: sum(power, "minutes"), litresM: sum(gen, "litresM"), ...(money ? { powerLoss: sum(power, "loss"), fuelCost: sum(gen, "cost"), lossPerHour: await lossPerHour(x) } : {}) };
});
route("post", "/api/machines", { perm: "production.write", feature: "production", body: zMachine }, async (x) => { if (await x.db.machine.count({ where: { code: x.body.code, active: true } })) throw conflict("এই কোডের মেশিন আগেই আছে।", "This code is in use."); const m = await x.db.machine.create({ data: x.body as any }); await x.audit("create", "Machine", m.id, null, x.body); return m; });
route("put", "/api/machines/:id", { perm: "production.write", feature: "production", body: zMachine.partial() }, async (x) => { const old = await x.db.machine.findUnique({ where: { id: x.p.id! } }); if (!old) throw notFound(); const m = await x.db.machine.update({ where: { id: old.id }, data: x.body }); await x.audit("update", "Machine", m.id, old, x.body); return m; });
/** breakdown = নষ্ট হলো, fixed = ঠিক হলো। মেরামত, সার্ভিস ও তেলের টাকা খরচের খাতায় যায়। */
route("post", "/api/machine-logs", { perm: ["production.write", "work.approve"], feature: "production", body: z.object({ machineId: zId.nullish(), date: zDate, kind: z.enum(["service", "breakdown", "fixed", "loadshedding", "generator"]), minutes: z.number().int().min(0).max(43_200).default(0), cost: zMoney.default(0), loss: zMoney.nullish(), litresM: zQty.default(0), note: z.string().trim().max(200).nullish(), accountId: zId.nullish() }) }, async (x) => {
  const { accountId, loss, ...b } = x.body; if (b.date > x.today) throw bad("সামনের তারিখ দেওয়া যায় না।", "The date is in the future.");
  if (["service", "breakdown", "fixed"].includes(b.kind)) { const m = b.machineId ? await x.db.machine.findUnique({ where: { id: b.machineId } }) : null; if (!m) throw bad("কোন মেশিন বাছুন।", "Choose the machine."); if (b.kind === "service" && (!m.lastService || m.lastService < b.date)) await x.db.machine.update({ where: { id: m.id }, data: { lastService: b.date } }); }
  if (b.kind === "loadshedding" && !b.minutes) throw bad("কত মিনিট বিদ্যুৎ ছিল না লিখুন।", "Enter the minutes.");
  if (b.cost) x.need("production.write");
  const l = await x.db.machineLog.create({ data: { ...b, loss: loss ?? (b.minutes ? mulDiv(await lossPerHour(x), b.minutes, 60) : 0) } as any });
  if (b.cost) await spend(x, { date: b.date, category: b.kind === "generator" ? "fuel" : "machine", amount: b.cost, accountId, note: b.note });
  await x.audit("create", "MachineLog", l.id, null, x.body); return { id: l.id };
});
