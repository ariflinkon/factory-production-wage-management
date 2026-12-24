import { moveUnit } from "../lib/units.ts";
import { z } from "zod";
import { ageOn, addDays, addMonths, daysBetween, maskPhone, mfsNumber, mobile, nid, resignBenefit, workingDays, addWorkingDays, mulDiv } from "@k/core";
import { bad, conflict, Fail, notFound, route, zDate, zId, zMoney, type Ctx } from "../lib/http.ts";
import { blind, hash, open, seal, sealed, token } from "../lib/crypto.ts";
import { db } from "../lib/db.ts";
import { config } from "../lib/config.ts";
import { decodeUpload, logErased, removeRaw, saveFile } from "../lib/files.ts";
import { balance, balances, defaultAccount, nextNo, openPeriod, post } from "../lib/ledger.ts";
import { settingsOf } from "../lib/setup.ts";

const person = z.object({ name: z.string().max(80), phone: z.string().max(20), relation: z.string().max(40).optional() });
export const zWorker = z.object({
  code: z.string().trim().max(20).optional(), name: z.string().trim().min(1, "শ্রমিকের নাম লিখুন।").max(80), nameEn: z.string().max(80).nullish(),
  unitId: zId.nullish(), teamId: zId.nullish(), shiftId: zId.nullish(), designation: z.string().max(60).nullish(), grade: z.string().max(20).nullish(), skills: z.string().max(200).nullish(),
  kind: z.enum(["permanent", "probation", "temporary", "seasonal", "substitute", "home"]).default("permanent"), gender: z.enum(["f", "m", "o"]).nullish(), birthDate: zDate.nullish(), joinDate: zDate,
  wageType: z.enum(["piece", "daily", "hourly", "monthly", "mixed"]).default("piece"), payCycle: z.enum(["weekly", "half", "monthly"]).default("weekly"),
  nid: z.string().max(30).nullish(), mobile: z.string().max(20).nullish(), payMethod: z.enum(["cash", "bkash", "nagad", "rocket", "bank"]).default("cash"), payNumber: z.string().max(40).nullish(),
  emergency: person.nullish(), guardian: person.nullish(), nightConsent: z.boolean().default(false), consent: z.boolean().default(false), pfMember: z.boolean().default(false),
  photo: z.string().nullish(), fitnessCert: z.string().nullish(), confirm: z.array(z.string()).default([]),
  wage: z.object({ from: zDate.optional(), basic: zMoney.nullish(), da: zMoney.default(0), houseRent: zMoney.default(0), medical: zMoney.default(0), transport: zMoney.default(0), food: zMoney.default(0), dailyRate: zMoney.nullish(), hourlyRate: zMoney.nullish() }).optional(),
  oldAdvance: z.object({ amount: zMoney, instalment: zMoney, date: zDate }).nullish(), oldDue: z.object({ amount: z.number().int(), date: zDate }).nullish(),
});
type WorkerIn = z.infer<typeof zWorker>;
export const teamWhere = (x: Ctx, perm: any) => (x.scope(perm) === "team" ? { teamId: { in: x.me.teamIds } } : {});

export function workerOut(x: Ctx, w: any, more: object = {}) {
  const priv = x.can("private.read");
  return {
    id: w.id, code: w.code, name: w.name, nameEn: w.nameEn, unitId: w.unitId, teamId: w.teamId, shiftId: w.shiftId, designation: w.designation, status: w.status, kind: w.kind, gender: w.gender, joinDate: w.joinDate, leaveDate: w.leaveDate, isSample: w.isSample,
    ...(x.can("photo.read") ? { photo: w.photoFile } : {}),
    ...(x.can("rate.read") ? { grade: w.grade, wageType: w.wageType, payCycle: w.payCycle, payMethod: w.payMethod, pfMember: w.pfMember } : {}),
    ...(x.can("worker.write") ? { skills: w.skills, birthDate: w.birthDate, nightConsent: w.nightConsent, consentAt: w.consentAt, fitnessCert: w.fitnessCertFile, flags: w.reviewFlags, hasNid: !!w.nidEnc, hasMobile: !!w.mobileEnc } : {}),
    ...(priv && w.mobileEnc ? { mobileMasked: maskPhone(open(w.mobileEnc)!) } : {}),
    ...more,
  };
}
route("get", "/api/workers", { perm: "worker.read", q: z.object({ all: z.string().optional() }) }, async (x) => {
  const list = await x.db.worker.findMany({ where: { ...teamWhere(x, "worker.read"), status: x.q.all ? { not: "removed" } : "active" }, orderBy: { code: "asc" } });
  const due = x.can("wage.read") ? await balances(x.db, "wage") : null;
  return list.map((w) => workerOut(x, w, due ? { due: due.get(w.id) ?? 0 } : {}));
});

/** বয়স, দুবার NID/মোবাইল। আটকানোর মতো হলে Fail, নইলে সতর্কতা। */
async function check(x: Ctx, b: WorkerIn, id?: string) {
  const { law } = await settingsOf(x.db, x.me.factoryId);
  const warn: { code: string; bn: string; en: string }[] = [];
  const N = b.nid ? nid(b.nid) : null, M = b.mobile ? mobile(b.mobile) : null;
  if (b.nid && !N) throw bad("NID ১০, ১৩ বা ১৭ সংখ্যার হয়। আবার দেখে লিখুন।", "An NID has 10, 13 or 17 digits.");
  if (b.mobile && !M) throw bad("মোবাইল নম্বর ০১ দিয়ে শুরু ১১ সংখ্যার হবে।", "A mobile number has 11 digits and starts with 01.");
  const P = b.payNumber ? (b.payMethod === "bank" ? b.payNumber.trim() : mfsNumber(b.payMethod, b.payNumber)) : null;
  if (b.payNumber && !P) throw bad("টাকা পাঠানোর নম্বর ঠিক নয়। ১১ সংখ্যার নম্বর দিন।", "The payment number is not valid.");
  if (b.birthDate) {
    const age = ageOn(b.birthDate, b.joinDate);
    if (ageOn(b.birthDate, x.today) < law.minAge) throw new Fail(422, "UNDER_AGE", `বয়স ${law.minAge} বছরের কম। শ্রম আইনে কাজে নেওয়া যায় না।`, `Younger than ${law.minAge}. The labour law does not allow this.`);
    if (Math.min(age, ageOn(b.birthDate, x.today)) < law.adultAge && !b.fitnessCert && !(id && (await x.db.worker.findUnique({ where: { id } }))?.fitnessCertFile)) warn.push({ code: "adolescent", bn: `বয়স ${law.adultAge}-এর কম। সক্ষমতা সনদ ও অভিভাবকের সম্মতি লাগবে, দিনে ${law.adolescentDayMinutes / 60} ঘণ্টার বেশি নয়।`, en: "Under 18: a fitness certificate, the guardian's consent and shorter hours are required." });
    if (ageOn(b.birthDate, x.today) < law.adultAge && !b.guardian?.name) throw bad("১৮-এর কম হলে অভিভাবকের নাম ও মোবাইল লিখুন।", "For under 18, enter the guardian's name and mobile.");
  }
  const nidHash = N && blind(x.me.factoryId, "nid", N), mobileHash = M && blind(x.me.factoryId, "mobile", M);
  for (const [h, field, bn, en] of [[nidHash, "nidHash", "এই NID", "This NID"], [mobileHash, "mobileHash", "এই মোবাইল নম্বর", "This mobile number"]] as const) {
    if (!h) continue;
    const other = await x.db.worker.findFirst({ where: { [field]: h, ...(id ? { id: { not: id } } : {}) } });
    if (other) warn.push({ code: field, bn: `${bn} আগে থেকেই ${other.name} (${other.code})-এর নামে আছে।`, en: `${en} already belongs to ${other.name} (${other.code}).` });
  }
  if ((b.wageType === "monthly" || b.wageType === "mixed") && b.wage && !b.wage.basic) warn.push({ code: "basic", bn: "মূল মজুরি আলাদা লেখা নেই। ওভারটাইম ও কর্তনের হিসাব হবে না।", en: "Basic wage is empty, so overtime and cuts cannot be worked out." });
  const left = warn.filter((w) => !b.confirm.includes(w.code));
  if (left.length) throw new Fail(409, "CONFIRM", left[0]!.bn, left[0]!.en, { confirm: left });
  return { N, M, P, nidHash, mobileHash, flags: warn.map((w) => w.code) };
}
export async function saveWorker(x: Ctx, b: WorkerIn, id?: string, extra: object = {}) {
  const k = await check(x, b, id);
  const { nid: _n, mobile: _m, payNumber: _p, emergency, guardian, consent, photo, fitnessCert, confirm: _c, wage, oldAdvance, oldDue, code, ...d } = b;
  const old = id ? await x.db.worker.findUnique({ where: { id } }) : null;
  if (id && !old) throw notFound();
  const data: any = { ...d, ...extra, reviewFlags: k.flags, ...(k.N ? { nidEnc: seal(k.N), nidHash: k.nidHash } : {}), ...(k.M ? { mobileEnc: seal(k.M), mobileHash: k.mobileHash } : {}), ...(k.P ? { payNumberEnc: seal(k.P) } : {}), ...(emergency !== undefined ? { emergencyEnc: sealed(emergency && JSON.stringify(emergency)) } : {}), ...(guardian !== undefined ? { guardianEnc: sealed(guardian && JSON.stringify(guardian)) } : {}), ...(consent && !old?.consentAt ? { consentAt: new Date(), consentBy: x.me.memberId } : {}), ...(code ? { code } : {}) };
  if (!id && !code) { do data.code = String(await nextNo(x.db, "worker")).padStart(3, "0"); while (await x.db.worker.count({ where: { code: data.code } })); }
  if (old?.unitId && d.unitId && d.unitId !== old.unitId) await moveUnit(x, old, d.unitId, x.today);
  const w = id ? await x.db.worker.update({ where: { id }, data }) : await x.db.worker.create({ data });
  if (photo) { const f = await saveFile(x.db, x.me.factoryId, decodeUpload(photo), "photo", w.id, x.me.memberId); await x.db.worker.update({ where: { id: w.id }, data: { photoFile: f.id } }); }
  if (fitnessCert) { const f = await saveFile(x.db, x.me.factoryId, decodeUpload(fitnessCert, { pdf: true }), "fitness", w.id, x.me.memberId); await x.db.worker.update({ where: { id: w.id }, data: { fitnessCertFile: f.id } }); }
  if (wage) await saveStructure(x, w.id, { ...wage, from: wage.from ?? d.joinDate });
  if (!id && oldAdvance?.amount) {
    const l = await x.db.loan.create({ data: { workerId: w.id, kind: "opening", date: oldAdvance.date, amount: oldAdvance.amount, instalment: oldAdvance.instalment || oldAdvance.amount, reason: "পুরোনো খাতার অগ্রিম", status: "active", approvedBy: x.me.memberId } as any });
    await post(x.db, x.me.memberId, [{ book: "advance", subjectId: l.id, date: oldAdvance.date, amount: oldAdvance.amount, kind: "opening", refType: "Loan", refId: l.id }]);
  }
  if (!id && oldDue?.amount) await post(x.db, x.me.memberId, [{ book: "wage", subjectId: w.id, date: oldDue.date, amount: oldDue.amount, kind: "opening", refType: "Worker", refId: w.id, note: "পুরোনো খাতার বকেয়া" }]);
  await x.audit(id ? "update" : "create", "Worker", w.id, old && { name: old.name, wageType: old.wageType, teamId: old.teamId, grade: old.grade }, { ...d, code: w.code, changed: [k.N && "nid", k.M && "mobile", k.P && "payNumber", photo && "photo"].filter(Boolean) });
  return w;
}
async function saveStructure(x: Ctx, workerId: string, s: any) {
  const last = await x.db.wageStructure.findFirst({ where: { workerId }, orderBy: [{ from: "desc" }, { createdAt: "desc" }] });
  const { from, ...rest } = s;
  const same = last && Object.entries(rest).every(([k, v]) => Number((last as any)[k] ?? 0) === Number(v ?? 0));
  if (same) return;
  if (last) x.need("rate.write");
  const slip = await x.db.wageSlip.findFirst({ where: { workerId, runId: { in: (await x.db.wageRun.findMany({ where: { status: { in: ["approved", "part_paid", "paid", "locked"] }, to: { gte: from } }, select: { id: true } })).map((r) => r.id) } } });
  if (slip && last) throw new Fail(423, "RATE_LOCKED", "এই তারিখের মজুরি চূড়ান্ত হয়ে গেছে। পরের তারিখ থেকে নতুন বেতন দিন।", "Wages for this date are final. Use a later date.");
  await x.db.wageStructure.create({ data: { workerId, from, ...rest, by: x.me.memberId } as any });
  await x.audit("update", "WageStructure", workerId, last, { from, ...rest });
}
route("post", "/api/workers", { perm: "worker.write", body: zWorker }, async (x) => workerOut(x, await saveWorker(x, x.body)));
route("put", "/api/workers/:id", { perm: "worker.write", body: zWorker }, async (x) => workerOut(x, await saveWorker(x, x.body, x.p.id!)));

route("get", "/api/workers/:id", { perm: "worker.read" }, async (x) => {
  const w = await x.db.worker.findFirst({ where: { id: x.p.id!, ...teamWhere(x, "worker.read") } });
  if (!w) throw notFound();
  const [structures, docs, items, loans, left] = await Promise.all([
    x.can("wage.read") ? x.db.wageStructure.findMany({ where: { workerId: w.id }, orderBy: [{ from: "desc" }, { createdAt: "desc" }] }) : [],
    x.can("private.read") ? x.db.workerDocument.findMany({ where: { workerId: w.id } }) : [],
    x.can("worker.write") ? x.db.issuedItem.findMany({ where: { workerId: w.id } }) : [],
    x.can("advance.read") ? x.db.loan.findMany({ where: { workerId: w.id }, orderBy: { createdAt: "desc" } }) : [],
    x.can("leave.reason") ? leaveLeft(x, w) : [],
  ]);
  const lb = await balances(x.db, "advance", loans.map((l) => l.id));
  const ledger = x.can("wage.read") ? await x.db.ledgerEntry.findMany({ where: { book: "wage", subjectId: w.id }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 60 }) : undefined;
  const links = x.can("worker.write") ? (await db.platform.publicLink.findMany({ where: { factoryId: x.me.factoryId, kind: "worker", targetId: w.id, revokedAt: null } })).map((l) => ({ id: l.id, expiresAt: l.expiresAt, lastSeenAt: l.lastSeenAt, views: l.views })) : [];
  return workerOut(x, w, { structures, docs, items, leaves: left, links, ...(x.can("advance.read") ? { loans: loans.map((l) => ({ ...l, left: lb.get(l.id) ?? 0 })) } : {}), ...(ledger ? { ledger, due: await balance(x.db, "wage", w.id) } : {}) });
});
/** গোপন তথ্য: একবারে একটি ঘর, দেখলেই log */
route("get", "/api/workers/:id/private/:field", {}, async (x) => {
  const field = x.p.field!;
  const map: Record<string, [any, string]> = { nid: ["private.read", "nidEnc"], mobile: ["private.read", "mobileEnc"], emergency: ["private.read", "emergencyEnc"], guardian: ["private.read", "guardianEnc"], payNumber: ["paynumber.read", "payNumberEnc"] };
  if (!map[field]) throw notFound();
  x.need(map[field]![0]);
  const w = await x.db.worker.findUnique({ where: { id: x.p.id! } });
  if (!w) throw notFound();
  await x.db.privateView.create({ data: { by: x.me.memberId, byName: x.me.name, workerId: w.id, field } as any });
  return { value: open((w as any)[map[field]![1]]) };
});
route("get", "/api/workers/:id/views", { perm: "audit.read" }, (x) => x.db.privateView.findMany({ where: { workerId: x.p.id! }, orderBy: { at: "desc" }, take: 100 }));
route("post", "/api/workers/:id/documents", { perm: "worker.write", body: z.object({ name: z.string().max(80), kind: z.string().max(30).default("other"), file: z.string() }) }, async (x) => {
  const f = await saveFile(x.db, x.me.factoryId, decodeUpload(x.body.file, { pdf: true }), "document", x.p.id!, x.me.memberId);
  return x.db.workerDocument.create({ data: { workerId: x.p.id!, kind: x.body.kind, name: x.body.name, file: f.id } as any });
});
route("post", "/api/workers/:id/items", { perm: "worker.write", body: z.object({ item: z.string().trim().min(1).max(80), qty: z.number().int().min(1).default(1), date: zDate }) }, (x) => x.db.issuedItem.create({ data: { ...x.body, workerId: x.p.id! } as any }));
route("post", "/api/items/:id/return", { perm: "worker.write", body: z.object({ date: zDate, condition: z.string().max(100).optional() }) }, (x) => x.db.issuedItem.update({ where: { id: x.p.id! }, data: { returnedDate: x.body.date, condition: x.body.condition } }));

/** ---------- শ্রমিকের লিংক: token শুধু একবার দেখা যায়, database-এ hash ---------- */
route("post", "/api/workers/:id/link", { perm: "worker.write", body: z.object({ days: z.number().int().min(1).max(365).nullish() }) }, async (x) => {
  if (!(await x.db.worker.count({ where: { id: x.p.id! } }))) throw notFound();
  await db.platform.publicLink.updateMany({ where: { factoryId: x.me.factoryId, kind: "worker", targetId: x.p.id!, revokedAt: null }, data: { revokedAt: new Date() } });
  const t = token(24);
  await db.platform.publicLink.create({ data: { factoryId: x.me.factoryId, tokenHash: hash(t), kind: "worker", targetId: x.p.id!, expiresAt: x.body.days ? new Date(x.now + x.body.days * 86_400_000) : null } });
  await x.audit("link", "Worker", x.p.id!);
  return { url: `${config.appUrl}/w#${t}` };
});
route("post", "/api/links/:id/revoke", { perm: "worker.write", readonlyOk: true }, async (x) => {
  const r = await db.platform.publicLink.updateMany({ where: { id: x.p.id!, factoryId: x.me.factoryId }, data: { revokedAt: new Date() } });
  if (!r.count) throw notFound();
  await x.audit("revoke_link", "PublicLink", x.p.id!);
});

/** ---------- ছুটি ---------- */
export async function leaveLeft(x: Ctx, w: { id: string; joinDate: string; birthDate: string | null; gender: string | null }) {
  const { law } = await settingsOf(x.db, x.me.factoryId);
  const year = Number(x.today.slice(0, 4)), from = `${year}-01-01`;
  const [taken, opening, worked] = await Promise.all([
    x.db.leaveRequest.findMany({ where: { workerId: w.id, status: "approved", from: { gte: from } } }), x.db.leaveOpening.findMany({ where: { workerId: w.id, year } }),
    x.db.attendance.count({ where: { workerId: w.id, date: { gte: addMonths(x.today, -12) }, status: { in: ["present", "half"] } } }),
  ]);
  const sum = (t: string) => taken.filter((l) => l.type === t).reduce((s, l) => s + l.days, 0);
  const open_ = (t: string) => opening.find((o) => o.type === t)?.days ?? 0;
  const oneYear = addMonths(w.joinDate, 12) <= x.today;
  const adult = !w.birthDate || ageOn(w.birthDate, x.today) >= law.adultAge;
  const rows = [["casual", law.casualDays], ["sick", law.sickDays], ["annual", oneYear ? Math.floor(worked / (adult ? law.annualPerDays : law.annualPerDaysAdolescent)) : 0], ...(w.gender === "f" ? [["maternity", law.maternityDays]] : [])] as [string, number][];
  return rows.map(([type, days]) => ({ type, total: days + open_(type), taken: sum(type), left: days + open_(type) - sum(type) }));
}
route("get", "/api/leaves", { perm: "worker.read" }, async (x) => {
  const ids = (await x.db.worker.findMany({ where: teamWhere(x, "worker.read"), select: { id: true } })).map((w) => w.id);
  const list = await x.db.leaveRequest.findMany({ where: { workerId: { in: ids } }, orderBy: { createdAt: "desc" }, take: 300 });
  // সুপারভাইজার শুধু "ছুটিতে" দেখে, ধরন বা কারণ নয়
  return list.map(({ reasonEnc, type, paid, ...l }) => (x.can("leave.reason") ? { ...l, type, paid, reason: open(reasonEnc) } : l));
});
route("post", "/api/leaves", { perm: ["leave.write", "attendance.write"], body: z.object({ workerId: zId, type: z.enum(["casual", "sick", "annual", "maternity", "unpaid"]), from: zDate, to: zDate, reason: z.string().max(300).optional() }) }, async (x) => {
  const w = await x.db.worker.findFirst({ where: { id: x.body.workerId, ...teamWhere(x, "worker.read") } });
  if (!w) throw notFound();
  if (x.body.to < x.body.from || daysBetween(x.body.from, x.body.to) > 200) throw bad("শেষ তারিখ শুরুর পরে দিন।", "The end date must be after the start.");
  const { wage } = await settingsOf(x.db, x.me.factoryId);
  const holidays = new Set((await x.db.holiday.findMany()).map((h) => h.date));
  const days = x.body.type === "maternity" ? daysBetween(x.body.from, x.body.to) + 1 : workingDays(x.body.from, x.body.to, { weekly: wage.weekly, holidays });
  const l = await x.db.leaveRequest.create({ data: { workerId: w.id, type: x.body.type, from: x.body.from, to: x.body.to, days, reasonEnc: sealed(x.body.reason), paid: x.body.type !== "unpaid" } as any });
  if (x.can("leave.write")) await decideLeave(x, l.id, true);
  return { id: l.id, days };
});
async function decideLeave(x: Ctx, id: string, ok: boolean) {
  const l = await x.db.leaveRequest.findUnique({ where: { id } });
  if (!l || l.status !== "asked") throw notFound();
  if (ok && l.paid) {
    const w = await x.db.worker.findUniqueOrThrow({ where: { id: l.workerId } });
    const left = (await leaveLeft(x, w)).find((r) => r.type === l.type)?.left ?? 0;
    if (l.days > left) throw conflict(`এই ছুটির বাকি ${left} দিন, চাওয়া হয়েছে ${l.days} দিন। দিন কমান বা বিনা বেতনে দিন।`, `Only ${left} days left, ${l.days} asked.`, "LEAVE_LIMIT");
  }
  await x.db.leaveRequest.update({ where: { id }, data: { status: ok ? "approved" : "refused", decidedBy: x.me.memberId } });
  if (ok) for (let d = l.from; d <= l.to; d = addDays(d, 1)) await x.db.attendance.upsert({ where: { factoryId_workerId_date: { factoryId: x.me.factoryId, workerId: l.workerId, date: d } }, create: { workerId: l.workerId, date: d, status: l.paid ? "leave" : "absent", source: "leave", by: x.me.memberId } as any, update: { status: l.paid ? "leave" : "absent", source: "leave" } });
  await x.audit(ok ? "approve" : "refuse", "LeaveRequest", id);
}
route("post", "/api/leaves/:id/decide", { perm: "leave.write", body: z.object({ ok: z.boolean() }) }, (x) => decideLeave(x, x.p.id!, x.body.ok));

/** ---------- চাকরি শেষ ও চূড়ান্ত হিসাব ---------- */
export async function dailyWage(x: Ctx, workerId: string): Promise<number> {
  const s = await x.db.wageStructure.findFirst({ where: { workerId }, orderBy: [{ from: "desc" }, { createdAt: "desc" }] });
  if (s?.basic) return mulDiv(Number(s.basic) + Number(s.da), 1, 30);
  if (s?.dailyRate) return Number(s.dailyRate);
  const from = addMonths(x.today, -3);
  const slips = await x.db.wageSlip.findMany({ where: { workerId, createdAt: { gte: new Date(from) } } });
  const days = await x.db.attendance.count({ where: { workerId, date: { gte: from }, status: { in: ["present", "half"] } } });
  return days ? mulDiv(slips.reduce((a, b) => a + Number(b.gross), 0), 1, days) : 0;
}
async function settlementOf(x: Ctx, id: string, date: string, kind: string) {
  const w = await x.db.worker.findUnique({ where: { id } });
  if (!w) throw notFound();
  const { law, wage } = await settingsOf(x.db, x.me.factoryId);
  const day = await dailyWage(x, id);
  const annual = (await leaveLeft(x, w)).find((l) => l.type === "annual")!.left;
  const benefit = kind === "resign" && w.kind === "permanent" ? resignBenefit({ joined: w.joinDate, left: date, dailyWage: day, law }) : { years: 0, days: 0, amount: 0 };
  const loans = await x.db.loan.findMany({ where: { workerId: id, status: "active" } });
  const lb = await balances(x.db, "advance", loans.map((l) => l.id));
  const advance = [...lb.values()].reduce((a, b) => a + b, 0);
  const pending = await x.db.workEntry.count({ where: { workerId: id, status: { in: ["submitted", "approved", "review"] } } });
  const items = await x.db.issuedItem.findMany({ where: { workerId: id, returnedDate: null } });
  const holidays = new Set((await x.db.holiday.findMany({ where: { date: { gte: date } } })).map((h) => h.date));
  const due = await balance(x.db, "wage", id), leaveAmount = Math.max(0, annual) * day;
  const total = due + leaveAmount + benefit.amount;
  return { due, dailyWage: day, leaveDays: Math.max(0, annual), leaveAmount, benefit, advance, advanceCut: Math.min(advance, Math.max(0, total)), net: Math.max(0, total - Math.min(advance, Math.max(0, total))), pending, items: items.map((i) => `${i.item} × ${i.qty}`), payBy: addWorkingDays(date, law.finalDeadlineDays, { weekly: wage.weekly, holidays }), loans: loans.map((l) => ({ id: l.id, left: lb.get(l.id) ?? 0 })) };
}
route("get", "/api/workers/:id/settlement", { perm: "wage.read", q: z.object({ date: zDate, kind: z.string() }) }, (x) => settlementOf(x, x.p.id!, x.q.date, x.q.kind));
route("post", "/api/workers/:id/leave-job", { perm: "wage.approve", body: z.object({ date: zDate, kind: z.enum(["resign", "terminated", "retired", "contract_end", "other"]), pay: z.boolean().default(false), method: z.string().default("cash") }) }, async (x) => {
  const s = await settlementOf(x, x.p.id!, x.body.date, x.body.kind);
  if (s.pending) throw conflict(`${s.pending}টি কাজের মজুরি এখনো হিসাব হয়নি। আগে মজুরি হিসাব করুন।`, `${s.pending} work entries are not in a wage run yet.`, "PENDING_WORK");
  await openPeriod(x, x.body.date);
  const id = x.p.id!, by = x.me.memberId, r = { refType: "Settlement", date: x.body.date };
  const row = await x.db.settlement.create({ data: { workerId: id, date: x.body.date, kind: x.body.kind, data: s as any, status: x.body.pay ? "paid" : "due", payBy: s.payBy, by } as any });
  let cut = s.advanceCut;
  const cuts = s.loans.map((l) => { const a = Math.min(l.left, cut); cut -= a; return { ...l, a }; }).filter((l) => l.a > 0);
  await post(x.db, by, [
    { ...r, refId: row.id, book: "wage", subjectId: id, amount: s.leaveAmount, kind: "leave_pay", note: "অব্যবহৃত ছুটি" },
    { ...r, refId: row.id, book: "wage", subjectId: id, amount: s.benefit.amount, kind: "benefit", note: "আইনি সুবিধা" },
    { ...r, refId: row.id, book: "wage", subjectId: id, amount: -s.advanceCut, kind: "instalment", note: "অগ্রিম কর্তন" },
    ...cuts.map((l) => ({ ...r, refId: row.id, book: "advance" as const, subjectId: l.id, amount: -l.a, kind: "instalment" })),
  ]);
  if (s.leaveAmount + s.benefit.amount) await x.db.labourShare.create({ data: { workerId: id, date: x.body.date, amount: s.leaveAmount + s.benefit.amount } as any });
  if (x.body.pay && s.net > 0) {
    const accountId = await defaultAccount(x.db);
    const p = await x.db.wagePayment.create({ data: { workerId: id, date: x.body.date, amount: s.net, method: x.body.method, accountId, by } as any });
    await post(x.db, by, [{ ...r, refId: p.id, refType: "WagePayment", book: "wage", subjectId: id, amount: -s.net, kind: "payment" }, { ...r, refId: p.id, refType: "WagePayment", book: "cash", subjectId: accountId, amount: -s.net, kind: "wage" }]);
  }
  await x.db.worker.update({ where: { id }, data: { status: "left", leaveDate: x.body.date, leaveKind: x.body.kind } });
  const m = await x.db.member.findMany({ where: { workerId: id, active: true } });
  for (const u of m) { await x.db.member.update({ where: { id: u.id }, data: { active: false } }); await db.platform.session.updateMany({ where: { factoryId: x.me.factoryId, memberId: u.id }, data: { revokedAt: new Date() } }); }
  await x.audit("leave_job", "Worker", id, null, { ...x.body, net: s.net });
  return { id: row.id, ...s };
});
route("post", "/api/workers/:id/rejoin", { perm: "worker.write", body: z.object({ date: zDate }) }, async (x) => {
  const w = await x.db.worker.findUnique({ where: { id: x.p.id! } });
  if (!w || w.status !== "left" || w.anonymisedAt) throw notFound();
  await x.db.worker.update({ where: { id: w.id }, data: { status: "active", joinDate: x.body.date, leaveDate: null, leaveKind: null } });
  await x.audit("rejoin", "Worker", w.id, { joinDate: w.joinDate, leaveDate: w.leaveDate }, x.body);
});

/** ব্যক্তিগত তথ্য মোছা: টাকার অঙ্ক থাকে, মানুষটিকে আর চেনা যায় না */
export async function erasePerson(x: Pick<Ctx, "db" | "me">, id: string) {
  const w = await x.db.worker.findUnique({ where: { id } });
  if (!w) return;
  const blank = `মুছে ফেলা #${w.code}`;
  await x.db.worker.update({ where: { id }, data: { name: blank, nameEn: null, nidEnc: null, nidHash: null, mobileEnc: null, mobileHash: null, payNumberEnc: null, emergencyEnc: null, guardianEnc: null, photoFile: null, fitnessCertFile: null, birthDate: null, gender: null, skills: null, consentAt: null, anonymisedAt: new Date() } });
  const files = await x.db.storedFile.findMany({ where: { subjectId: id } });
  await x.db.workerDocument.deleteMany({ where: { workerId: id } });
  await x.db.storedFile.deleteMany({ where: { subjectId: id } });
  for (const s of await x.db.wageSlip.findMany({ where: { workerId: id } })) await x.db.wageSlip.update({ where: { id: s.id }, data: { worker: { ...(s.worker as object), name: blank, nameEn: null, payNumber: null } } });
  await x.db.leaveRequest.updateMany({ where: { workerId: id }, data: { reasonEnc: null } });
  await x.db.dispute.updateMany({ where: { workerId: id }, data: { text: "—", answer: null } });
  await x.db.$executeRaw`SELECT erase_worker_audit(${id}::uuid, ${w.name}, ${blank})`;
  await db.platform.publicLink.updateMany({ where: { factoryId: x.me.factoryId, targetId: id }, data: { revokedAt: new Date() } });
  if (!(await x.db.erasedPerson.count({ where: { workerId: id } }))) await x.db.erasedPerson.create({ data: { workerId: id, code: w.code } as any });
  for (const f of files) await removeRaw(f.path);
  await logErased(x.me.factoryId, id);
}
route("post", "/api/workers/:id/erase", { perm: "settings.write", body: z.object({ code: z.string() }) }, async (x) => {
  const w = await x.db.worker.findUnique({ where: { id: x.p.id! } });
  if (!w) throw notFound();
  if (w.status !== "left") throw conflict("আগে চাকরি শেষ ও চূড়ান্ত হিসাব করুন।", "Finish the final settlement first.");
  if (x.body.code !== w.code) throw bad("নিশ্চিত করতে শ্রমিকের কোড ঠিকমতো লিখুন।", "Type the worker's code to confirm.");
  await erasePerson(x, w.id);
  await x.audit("erase", "Worker", w.id);
});
/** শ্রমিক নিজের তথ্যের কপি চাইলে */
route("get", "/api/workers/:id/copy", { perm: "private.read" }, async (x) => {
  const w = await x.db.worker.findUnique({ where: { id: x.p.id! } });
  if (!w) throw notFound();
  await x.db.privateView.create({ data: { by: x.me.memberId, byName: x.me.name, workerId: w.id, field: "copy" } as any });
  const id = { workerId: w.id };
  const body = { profile: { ...workerOut(x, w), nid: open(w.nidEnc), mobile: open(w.mobileEnc), payNumber: open(w.payNumberEnc), emergency: open(w.emergencyEnc), birthDate: w.birthDate, consentAt: w.consentAt }, wages: await x.db.wageStructure.findMany({ where: id }), slips: await x.db.wageSlip.findMany({ where: id }), attendance: await x.db.attendance.findMany({ where: id }), views: await x.db.privateView.findMany({ where: id }) };
  return new Response(JSON.stringify(body, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="worker-${encodeURIComponent(w.code)}.json"` } });
});
