import { z } from "zod";
import QRCode from "qrcode";
import { canMove, formatQty } from "@k/core";
import { After, bad, conflict, Fail, notFound, route, zDate, zId, zMoney, zQty, type Ctx } from "../lib/http.ts";
import { getLot, lockLot, lotUsed, makeLot } from "../lib/lots.ts";
import { lotMaterials } from "../lib/stock.ts";
import { stepTotals } from "../lib/work.ts";
import { bundleLabels, jobCards } from "../print/production.ts";
import { letterhead, printFile, zPaper } from "./docs.ts";
import { lotBoard } from "./overview.ts";

/** চুক্তির টাকা মজুরির তথ্য, তাই রেট দেখার অনুমতি ছাড়া যায় না */
const seen = <T extends { contractAmount?: unknown }>(x: Ctx, l: T) => { if (x.can("rate.read")) return l; const { contractAmount: _c, ...r } = l; return r; };
route("get", "/api/lots", { perm: "production.read", q: z.object({ status: z.enum(["open", "done", "cancelled"]).default("open"), orderId: zId.optional() }) }, async (x) => {
  const list = await lotBoard(x, { ...(x.q.orderId ? { orderId: x.q.orderId } : {}), status: x.q.status === "open" ? { in: ["created", "running", "paused"] } : x.q.status });
  const orders = new Map((await x.db.order.findMany({ where: { id: { in: list.map((l) => l.orderId).filter(Boolean) as string[] } }, select: { id: true, code: true, partyId: true } })).map((o) => [o.id, o])), parties = new Map((await x.db.party.findMany({ select: { id: true, name: true } })).map((p) => [p.id, p.name]));
  return list.map((l) => seen(x, { ...l, order: l.orderId ? orders.get(l.orderId)?.code : null, party: l.orderId ? parties.get(orders.get(l.orderId)?.partyId ?? "") : null }));
});
const zLot = z.object({ productId: zId, orderId: zId.nullish(), size: z.string().trim().max(20).nullish(), color: z.string().trim().max(40).nullish(), qtyM: zQty.min(1000, "কত পিসের লট লিখুন।"), dueDate: zDate.nullish(), priority: z.number().int().min(0).max(3).default(0), unitId: zId.nullish(), contractAmount: zMoney.nullish(), contractTeamId: zId.nullish() });
route("post", "/api/lots", { perm: "production.write", feature: "production", body: zLot }, async (x) => {
  if (x.body.contractAmount) { if (x.me.role !== "owner") x.need("rate.write"); if (!x.body.contractTeamId) throw bad("চুক্তির কাজ কোন দলের বাছুন।", "Choose the team for the contract."); }
  if (x.body.orderId) { const o = await x.db.order.findUnique({ where: { id: x.body.orderId } }); if (!o) throw notFound(); if (!["confirmed", "production", "part_delivered"].includes(o.status)) throw conflict("আগে অর্ডার পাকা করুন।", "Confirm the order first."); if (o.status === "confirmed") await x.db.order.update({ where: { id: o.id }, data: { status: "production" } }); }
  return makeLot(x, x.body);
});
route("get", "/api/lots/:id", { perm: "production.read" }, async (x) => {
  const [l] = await lotBoard(x, { id: x.p.id! }); if (!l) throw notFound();
  const [bundles, assigned, subs, quality, order, parent, kids, bom, received] = await Promise.all([x.db.bundle.findMany({ where: { lotId: l.id, active: true }, orderBy: { createdAt: "asc" } }), assignments(x, { lotId: l.id }), x.db.subJob.findMany({ where: { lotId: l.id }, orderBy: { date: "desc" } }), x.db.qualityNote.findMany({ where: { lotId: l.id }, orderBy: { date: "desc" } }), l.orderId ? x.db.order.findUnique({ where: { id: l.orderId } }) : null, l.parentId ? x.db.lot.findUnique({ where: { id: l.parentId }, select: { id: true, code: true } }) : null, x.db.lot.findMany({ where: { parentId: l.id }, select: { id: true, code: true, qtyM: true } }), l.bomVersionId ? x.db.bomVersion.findUnique({ where: { id: l.bomVersionId } }) : null, receivedM(x, l.id)]);
  const mine = x.scope("work.read") === "team" ? (await x.db.worker.findMany({ where: { teamId: { in: x.me.teamIds } }, select: { id: true } })).map((w) => w.id) : null;
  const work = !x.can("work.read") ? [] : await x.db.workEntry.findMany({ where: { lotId: l.id, ...(mine ? { OR: [{ workerId: { in: mine } }, { teamId: { in: x.me.teamIds } }] } : {}) }, orderBy: { receivedAt: "desc" }, take: 100, select: { id: true, date: true, workerId: true, teamId: true, stepId: true, bundleId: true, goodM: true, rejectM: true, repairM: true, kind: true, status: true } });
  const workers = new Map((await x.db.worker.findMany({ where: { id: { in: work.map((w) => w.workerId).filter(Boolean) as string[] } }, select: { id: true, name: true } })).map((w) => [w.id, w.name])), teams = new Map((await x.db.team.findMany({ select: { id: true, name: true } })).map((t) => [t.id, t.name])), parties = new Map((await x.db.party.findMany({ select: { id: true, name: true } })).map((p) => [p.id, p.name])), step = (id: string | null) => l.steps.find((s) => s.stepId === id)?.name;
  const doneSteps = await x.db.workEntry.findMany({ where: { bundleId: { in: bundles.map((b) => b.id) }, status: { notIn: ["review", "returned", "corrected"] } }, select: { bundleId: true, stepId: true } });
  return seen(x, { ...l, order: order?.code ?? null, party: order ? parties.get(order.partyId) : null, parent, kids, bomVersion: bom?.version ?? null, receivedM: received, used: await lotUsed(x, l.id),
    bundles: bundles.map((b) => ({ ...b, done: doneSteps.filter((d) => d.bundleId === b.id).map((d) => step(d.stepId)) })), assigned, quality: quality.map((q) => ({ ...q, step: step(q.stepId) })),
    subs: subs.map((s) => ({ id: s.id, party: parties.get(s.partyId), step: step(s.stepId), qtyM: s.qtyM, goodM: s.goodM, rejectM: s.rejectM, lostM: s.lostM, status: s.status, date: s.date, dueDate: s.dueDate })),
    work: work.map((w) => ({ ...w, step: step(w.stepId), who: w.workerId ? workers.get(w.workerId) : teams.get(w.teamId ?? "") })),
    ...(x.can("stock.request") ? { materials: (await lotMaterials(x.db, l)).map((m) => { if (x.can("stock.price")) return m; const { value: _v, ...r } = m; return r; }) } : {}) });
});
route("put", "/api/lots/:id", { perm: "production.write", feature: "production", body: z.object({ qtyM: zQty.min(1000).optional(), color: z.string().trim().max(40).nullish(), dueDate: zDate.nullish(), priority: z.number().int().min(0).max(3).optional(), unitId: zId.nullish(), orderId: zId.nullish() }) }, async (x) => {
  await lockLot(x, x.p.id!); const l = await getLot(x, x.p.id!), b = x.body;
  if (["done", "cancelled"].includes(l.status)) throw conflict("শেষ লট বদলানো যায় না।", "A finished lot cannot be changed.");
  if (b.qtyM !== undefined && b.qtyM < Number(l.qtyM)) { const first = await x.db.productStep.findFirst({ where: { productId: l.productId }, orderBy: { seq: "asc" } }), used = first ? (await stepTotals(x.db, l.id, first.stepId)).used : 0, inB = await bundledM(x, l.id); if (b.qtyM < Math.max(used, inB)) throw conflict(`এই লটে ${formatQty(Math.max(used, inB))} পিসের কাজ বা বান্ডিল হয়ে গেছে। এর কম করা যাবে না।`, "More pieces than that are already in work or bundles."); }
  if (b.orderId && b.orderId !== l.orderId && !(await x.db.order.count({ where: { id: b.orderId } }))) throw notFound();
  await x.db.lot.update({ where: { id: l.id }, data: b }); await x.audit("update", "Lot", l.id, l, b);
});

/** ---------- তৈরি মাল গুদামে, লট শেষ ---------- */
export const receivedM = async (x: Pick<Ctx, "db">, lotId: string) => Number((await x.db.finishedMove.aggregate({ where: { lotId, kind: { in: ["made", "made_undo"] } }, _sum: { qtyM: true } }))._sum.qtyM ?? 0);
export async function lastGood(x: Pick<Ctx, "db">, l: { id: string; productId: string }) { const s = await x.db.productStep.findFirst({ where: { productId: l.productId }, orderBy: { seq: "desc" } }); return s ? (await stepTotals(x.db, l.id, s.stepId)).good : 0; }
export async function receive(x: Ctx, l: { id: string; productId: string; size: string | null; color: string | null }, qtyM: number, date: string) {
  if (qtyM > 0) await x.db.finishedMove.create({ data: { productId: l.productId, size: l.size, color: l.color, lotId: l.id, date, qtyM, kind: "made", by: x.me.memberId } as any });
}
route("post", "/api/lots/:id/receive", { perm: ["production.write", "stock.write"], feature: "production", body: z.object({ qtyM: zQty.min(1, "কত পিস উঠল লিখুন।"), date: zDate }) }, async (x) => {
  await lockLot(x, x.p.id!); const l = await getLot(x, x.p.id!), room = (await lastGood(x, l)) - (await receivedM(x, l.id));
  if (x.body.date > x.today) throw bad("সামনের তারিখ দেওয়া যায় না।", "The date is in the future.");
  if (x.body.qtyM > room) throw bad(`শেষ ধাপ পার হয়ে গুদামে ওঠার বাকি আছে ${formatQty(Math.max(0, room))}টি।`, "More than the pieces that finished the last step.", "OVER_DONE");
  await receive(x, l, x.body.qtyM, x.body.date); await x.audit("receive", "Lot", l.id, null, x.body);
});
route("post", "/api/lots/:id/move", { perm: ["production.write", "work.approve"], feature: "production", body: z.object({ to: z.enum(["running", "paused", "done", "cancelled"]), reason: z.string().trim().max(200).nullish(), confirm: z.boolean().default(false) }) }, async (x) => {
  await lockLot(x, x.p.id!); const l = await getLot(x, x.p.id!), to = x.body.to;
  if (["done", "cancelled"].includes(to) || l.status === "done") x.need("production.write");
  if (!canMove("lot", l.status, to)) throw conflict("এই অবস্থা থেকে সেখানে যাওয়া যায় না। পেজটি আবার খুলুন।", "That step is not possible now.", "BAD_STATE");
  if (to === "paused" && !x.body.reason) throw bad("কেন থামল লিখুন, যেমন সুতা নেই বা মেশিন নষ্ট।", "Write why it stopped.");
  if (to === "cancelled" && (await lotUsed(x, l.id))) throw conflict("এই লটে কাজ বা মাল লেখা আছে, তাই বাতিল করা যাবে না।", "This lot already has work or materials.");
  if (to === "done") {
    if (await x.db.subJob.count({ where: { lotId: l.id, status: { not: "closed" } } })) throw conflict("বাইরে পাঠানো মাল এখনো ফেরত আসেনি। আগে সেটি মেলান।", "Pieces sent outside are not back yet.");
    const good = await lastGood(x, l), bad = (await x.db.workEntry.aggregate({ where: { lotId: l.id, status: { notIn: ["review", "returned", "corrected"] } }, _sum: { rejectM: true } }))._sum.rejectM ?? 0n, short = Number(l.qtyM) - good - Number(bad);
    if (short > 0 && !x.body.confirm) throw new Fail(409, "CONFIRM", `${formatQty(Number(l.qtyM))} পিসের মধ্যে ${formatQty(good)}টি শেষ হয়েছে, ${formatQty(Number(bad))}টি বাতিল। বাকি ${formatQty(short)}টির হিসাব নেই। তবু লট শেষ করবেন?`, "Some pieces are not accounted for. Finish anyway?", { confirm: ["short"] });
    await receive(x, l, good - (await receivedM(x, l.id)), x.today);
  }
  await x.db.lot.update({ where: { id: l.id }, data: { status: to, statusAt: new Date(), pauseReason: to === "paused" ? x.body.reason : null, ...(to === "done" ? { doneDate: x.today } : l.status === "done" ? { doneDate: null } : {}), ...(to === "running" && !l.startDate ? { startDate: x.today } : {}) } });
  await x.audit("move", "Lot", l.id, { status: l.status }, x.body);
});

/** ---------- ভাগ ও জোড়া ---------- */
const bundledM = async (x: Pick<Ctx, "db">, lotId: string) => Number((await x.db.bundle.aggregate({ where: { lotId, active: true }, _sum: { qtyM: true } }))._sum.qtyM ?? 0);
route("post", "/api/lots/:id/split", { perm: "production.write", feature: "production", body: z.object({ qtyM: zQty.min(1000, "কত পিস আলাদা হবে লিখুন।") }) }, async (x) => {
  await lockLot(x, x.p.id!); const l = await getLot(x, x.p.id!), q = x.body.qtyM;
  if (["done", "cancelled"].includes(l.status)) throw conflict("শেষ লট ভাগ করা যায় না।", "A finished lot cannot be split.");
  if (l.contractAmount) throw conflict("চুক্তির লট ভাগ করা যায় না, কারণ টাকা পুরো লটের।", "A contract lot cannot be split.");
  const first = await x.db.productStep.findFirst({ where: { productId: l.productId }, orderBy: { seq: "asc" } }), started = first ? (await stepTotals(x.db, l.id, first.stepId)).used : 0, free = Number(l.qtyM) - Math.max(started, await bundledM(x, l.id));
  if (q > free || q >= Number(l.qtyM)) throw conflict(`শুরু না হওয়া ও বান্ডিলে না থাকা পিসই আলাদা করা যায়। এখন আছে ${formatQty(Math.max(0, Math.min(free, Number(l.qtyM) - 1000)))}টি।`, "Only pieces that have not started can be split off.", "OVER_FREE");
  await x.db.lot.update({ where: { id: l.id }, data: { qtyM: Number(l.qtyM) - q } });
  const n = await makeLot(x, { productId: l.productId, orderId: l.orderId, size: l.size, color: l.color, qtyM: q, dueDate: l.dueDate, priority: l.priority, unitId: l.unitId, parentId: l.id, bomVersionId: l.bomVersionId });
  await x.audit("split", "Lot", l.id, { qtyM: l.qtyM }, { qtyM: q, to: n.code }); return { id: n.id, code: n.code };
});
route("post", "/api/lots/:id/merge", { perm: "production.write", feature: "production", body: z.object({ from: zId }) }, async (x) => {
  if (x.body.from === x.p.id) throw bad("অন্য একটি লট বাছুন।", "Choose another lot.");
  for (const id of [x.p.id!, x.body.from].sort()) await lockLot(x, id);
  const a = await getLot(x, x.p.id!), b = await getLot(x, x.body.from);
  if (["done", "cancelled"].includes(a.status) || b.status !== "created" || (await lotUsed(x, b.id))) throw conflict("যে লটে কাজ বা মাল শুরু হয়নি শুধু সেটিই অন্য চালু লটে জোড়া যায়।", "Only a lot that has not started can be merged in.");
  if (a.contractAmount || b.contractAmount) throw conflict("চুক্তির লট জোড়া যায় না।", "Contract lots cannot be merged.");
  if (["productId", "size", "color", "orderId", "bomVersionId"].some((k) => (a as any)[k] !== (b as any)[k])) throw conflict("একই অর্ডার, পণ্য, সাইজ, রং ও রেসিপির লটই জোড়া যায়।", "Both lots must be for the same order, product, size, colour and recipe.");
  await x.db.lot.update({ where: { id: a.id }, data: { qtyM: Number(a.qtyM) + Number(b.qtyM) } });
  await x.db.bundle.updateMany({ where: { lotId: b.id }, data: { lotId: a.id } });
  await x.db.assignment.updateMany({ where: { lotId: b.id }, data: { lotId: a.id } });
  await x.db.lot.update({ where: { id: b.id }, data: { status: "cancelled", statusAt: new Date(), pauseReason: `${a.code} লটে জোড়া হয়েছে` } });
  await x.audit("merge", "Lot", a.id, { qtyM: a.qtyM }, { from: b.code, qtyM: b.qtyM });
});

/** ---------- বান্ডিল ---------- */
route("post", "/api/lots/:id/bundles", { perm: ["production.write", "work.approve"], feature: "production", body: z.object({ eachM: zQty.min(1000, "প্রতি বান্ডিলে কত পিস লিখুন।"), totalM: zQty.nullish() }) }, async (x) => {
  await lockLot(x, x.p.id!); const l = await getLot(x, x.p.id!);
  if (["done", "cancelled"].includes(l.status)) throw conflict("শেষ লটে বান্ডিল হয় না।", "This lot is finished.");
  const free = Number(l.qtyM) - (await bundledM(x, l.id)); let left = Math.min(free, x.body.totalM || free);
  if (left <= 0) throw conflict("এই লটের সব পিস বান্ডিলে আছে।", "Every piece is already in a bundle.");
  if (Math.ceil(left / x.body.eachM) > 500) throw bad("একবারে ৫০০টির বেশি বান্ডিল নয়। প্রতি বান্ডিলে বেশি পিস দিন।", "No more than 500 bundles at once.");
  let n = await x.db.bundle.count({ where: { code: { startsWith: l.code + "-" } } }); const rows = [];
  while (left > 0) { const q = Math.min(left, x.body.eachM); rows.push({ code: `${l.code}-${++n}`, lotId: l.id, size: l.size, color: l.color, qtyM: q }); left -= q; }
  await x.db.bundle.createMany({ data: rows as any }); await x.audit("bundles", "Lot", l.id, null, { count: rows.length, eachM: x.body.eachM }); return { count: rows.length };
});
route("post", "/api/bundles/:id/remove", { perm: "production.write", feature: "production" }, async (x) => {
  const b = await x.db.bundle.findUnique({ where: { id: x.p.id! } }); if (!b) throw notFound();
  if (await x.db.workEntry.count({ where: { bundleId: b.id, status: { not: "corrected" } } })) throw conflict("এই বান্ডিলে কাজ লেখা আছে, তাই সরানো যাবে না।", "Work is entered on this bundle.");
  await x.db.bundle.update({ where: { id: b.id }, data: { active: false } }); await x.audit("remove", "Bundle", b.id, { code: b.code });
});
/** আবার ছাপলে একই কোড, তাই আগের ছাপাটিও চলে */
route("get", "/api/lots/:id/labels", { perm: "production.read", q: zPaper }, async (x) => {
  const l = await getLot(x, x.p.id!), p = await x.db.product.findUnique({ where: { id: l.productId } }), list = await x.db.bundle.findMany({ where: { lotId: l.id, active: true, ...(x.q.ids ? { id: { in: x.q.ids.split(",") } } : {}) }, orderBy: { createdAt: "asc" }, take: 500 });
  if (!list.length) throw conflict("আগে বান্ডিল ভাগ করুন, তারপর লেবেল ছাপুন।", "Split into bundles first.");
  list.sort((a, b) => Number(a.code.split("-").at(-1)) - Number(b.code.split("-").at(-1)));
  return new After(async () => printFile(bundleLabels(await Promise.all(list.map(async (b) => ({ code: b.code, product: p!.name, size: b.size, color: b.color, qty: formatQty(Number(b.qtyM)), unit: p!.unit, qr: await QRCode.toDataURL("KB:" + b.id, { margin: 0, width: 240 }) }))), x.q.size), x.q.size, x.q.as, "labels"));
});
route("get", "/api/print/job-cards", { perm: "production.read", q: zPaper }, async (x) => {
  if (!x.q.ids) throw notFound();
  const lots = await lotBoard(x, { id: { in: x.q.ids.split(",").slice(0, 60) } }); if (!lots.length) throw notFound();
  const f = await letterhead(x), orders = new Map((await x.db.order.findMany({ where: { id: { in: lots.map((l) => l.orderId).filter(Boolean) as string[] } } })).map((o) => [o.id, o.code]));
  const cards = await Promise.all(lots.map(async (l) => ({ code: l.code, product: l.product!, unit: l.unit!, size: l.size, color: l.color, qty: formatQty(Number(l.qtyM)), order: l.orderId ? (orders.get(l.orderId) ?? null) : null, dueDate: l.dueDate, steps: l.steps.map((s) => s.name), materials: (await lotMaterials(x.db, l)).filter((m) => m.limitM !== null).map((m) => ({ name: m.name!, unit: m.unit!, qty: formatQty(m.limitM!) })) })));
  return new After(async () => printFile(jobCards(f, await Promise.all(cards.map(async (c, i) => ({ ...c, qr: await QRCode.toDataURL("KL:" + lots[i]!.id, { margin: 0, width: 260 }) }))), x.q.size), x.q.size, x.q.as, "job-card"));
});

/** ---------- কাজ বণ্টন ও দৈনিক টার্গেট ---------- */
async function assignments(x: Ctx, where: object) {
  const team = x.scope("work.read") === "team", rows = await x.db.assignment.findMany({ where: { ...where }, orderBy: [{ date: "desc" }, { createdAt: "asc" }], take: 300 });
  if (!rows.length) return [];
  const [workers, teams, machines, steps, lots, done] = await Promise.all([x.db.worker.findMany({ select: { id: true, name: true, teamId: true } }), x.db.team.findMany(), x.db.machine.findMany(), x.db.step.findMany(), x.db.lot.findMany({ where: { id: { in: rows.map((r) => r.lotId) } } }), x.db.workEntry.groupBy({ by: ["lotId", "stepId", "workerId", "teamId", "date"], where: { lotId: { in: rows.map((r) => r.lotId) }, date: { in: [...new Set(rows.map((r) => r.date))] }, status: { notIn: ["review", "returned", "corrected"] } }, _sum: { goodM: true } }) as any]);
  const of = (l: any[], id: string | null) => l.find((v) => v.id === id);
  return rows.map((r) => ({ ...r, worker: of(workers, r.workerId)?.name, team: of(teams, r.teamId)?.name, teamOf: r.teamId ?? of(workers, r.workerId)?.teamId, machine: of(machines, r.machineId)?.name, step: of(steps, r.stepId)?.name, lot: of(lots, r.lotId)?.code,
    doneM: (done as any[]).filter((d) => d.lotId === r.lotId && d.stepId === r.stepId && d.date === r.date && (r.workerId ? d.workerId === r.workerId : r.teamId ? d.teamId === r.teamId || of(workers, d.workerId)?.teamId === r.teamId : true)).reduce((s, d) => s + Number(d._sum.goodM ?? 0), 0) })).filter((r) => !team || !r.teamOf || x.me.teamIds.includes(r.teamOf));
}
route("get", "/api/assignments", { perm: "production.read", q: z.object({ date: zDate }) }, (x) => assignments(x, { date: x.q.date }));
route("post", "/api/assignments", { perm: ["production.write", "work.approve"], feature: "production", body: z.object({ lotId: zId, stepId: zId, workerId: zId.nullish(), teamId: zId.nullish(), machineId: zId.nullish(), date: zDate, targetM: zQty.min(1, "কত পিস টার্গেট লিখুন।") }) }, async (x) => {
  const b = x.body, l = await getLot(x, b.lotId);
  if (!b.workerId && !b.teamId && !b.machineId) throw bad("শ্রমিক, দল বা মেশিন বাছুন।", "Choose a worker, team or machine.");
  if (!(await x.db.productStep.count({ where: { productId: l.productId, stepId: b.stepId } }))) throw bad("এই পণ্যে এই ধাপ নেই।", "This product does not have this step.");
  if (x.scope("work.approve") === "team") { const w = b.workerId ? await x.db.worker.findUnique({ where: { id: b.workerId } }) : null, t = b.teamId ?? w?.teamId; if (!t || !x.me.teamIds.includes(t)) throw new Fail(403, "NOT_YOUR_TEAM", "শুধু নিজের দলে কাজ দিতে পারবেন।", "You can only assign to your own team."); }
  const same = await x.db.assignment.findFirst({ where: { lotId: b.lotId, stepId: b.stepId, workerId: b.workerId ?? null, teamId: b.teamId ?? null, machineId: b.machineId ?? null, date: b.date } });
  const r = same ? await x.db.assignment.update({ where: { id: same.id }, data: { targetM: b.targetM } }) : await x.db.assignment.create({ data: b as any });
  await x.audit("assign", "Lot", l.id, null, b); return r;
});
route("delete", "/api/assignments/:id", { perm: ["production.write", "work.approve"] }, async (x) => {
  const a = await x.db.assignment.findUnique({ where: { id: x.p.id! } }); if (!a) throw notFound();
  if (x.scope("work.approve") === "team") { const w = a.workerId ? await x.db.worker.findUnique({ where: { id: a.workerId } }) : null, t = a.teamId ?? w?.teamId; if (!t || !x.me.teamIds.includes(t)) throw notFound(); }
  await x.db.assignment.delete({ where: { id: a.id } }); await x.audit("unassign", "Lot", a.lotId, a);
});
