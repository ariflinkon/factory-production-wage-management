import { z } from "zod";
import QRCode from "qrcode";
import { addMonths, formatTaka } from "@k/core";
import { After, bad, hasFeature, limit, notFound, route, zDate, zId, type Ctx } from "../lib/http.ts";
import { db } from "../lib/db.ts";
import { config } from "../lib/config.ts";
import { hash, open, token } from "../lib/crypto.ts";
import { getRaw } from "../lib/files.ts";
import { settingsOf } from "../lib/setup.ts";
import { escpos, pdf, pdfResponse, png, roll } from "../print/render.ts";
import { cardsHtml, letterHtml, signSheetHtml, slipsHtml, d, type SlipDoc } from "../print/slip.ts";
import { sheetResponse, type Col, type Sheet } from "../print/table.ts";
import { payList } from "./wage.ts";

export async function letterhead(x: Pick<Ctx, "db" | "me">) {
  const f = await x.db.factory.findUniqueOrThrow({ where: { id: x.me.factoryId }, select: { name: true, address: true, logoFile: true, phoneEnc: true } });
  const file = f.logoFile ? await x.db.storedFile.findUnique({ where: { id: f.logoFile } }) : null;
  return { name: f.name, address: f.address, phone: open(f.phoneEnc), logo: file ? `data:${file.mime};base64,${(await getRaw(file.path)).toString("base64")}` : null };
}
export async function slipDocs(x: Pick<Ctx, "db" | "me">, where: object): Promise<SlipDoc[]> {
  const factory = await letterhead(x);
  const slips = await x.db.wageSlip.findMany({ where });
  const runs = new Map((await x.db.wageRun.findMany({ where: { id: { in: slips.map((s) => s.runId) } } })).map((r) => [r.id, r]));
  return slips.map((s): SlipDoc => { const r = runs.get(s.runId)!; return { factory, from: r.from, to: r.to, worker: s.worker, lines: s.lines as any, gross: Number(s.gross), cuts: Number(s.cuts), prior: Number(s.prior), loanCut: Number(s.loanCut), loans: s.loans as any[], net: Number(s.net), carry: Number(s.carry), paid: Number(s.paid), attendance: s.attendance }; }).sort((a, b) => (a.worker.code < b.worker.code ? -1 : 1));
}
export type Paper = "a4" | "a5" | "58" | "80";
export async function slipFile(list: SlipDoc[], size: Paper, as = "pdf"): Promise<Response> {
  if (!list.length) throw notFound();
  return printFile(slipsHtml(list, size), size, as, "slip");
}
/** A4/A5 হলে PDF; ৫৮/৮০ mm রোলে PDF, ছবি বা thermal প্রিন্টারের raster */
export async function printFile(html: string, size: Paper, as: string, name: string): Promise<Response> {
  if (size === "58" || size === "80") {
    const mm = Number(size) as 58 | 80;
    if (as === "png") return new Response((await png(html, mm)) as any, { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store" } });
    if (as === "escpos") return new Response((await escpos(html, mm)) as any, { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "private, no-store" } });
    return pdfResponse(await roll(html, mm), name);
  }
  return pdfResponse(await pdf(html, { format: size === "a5" ? "A5" : "A4", numbers: false }), name);
}
export const zPaper = z.object({ size: z.enum(["a4", "a5", "58", "80"]).default("a4"), as: z.enum(["pdf", "png", "escpos"]).default("pdf"), ids: z.string().max(8000).optional() });
route("get", "/api/runs/:id/slips", { perm: "wage.read", q: zPaper }, async (x) => { const list = await slipDocs(x, { runId: x.p.id!, ...(x.q.ids ? { id: { in: x.q.ids.split(",") } } : {}) }); return new After(() => slipFile(list, x.q.size, x.q.as)); });
route("get", "/api/slips/:id/file", { perm: "wage.read", q: zPaper }, async (x) => { const list = await slipDocs(x, { id: x.p.id! }); return new After(() => slipFile(list, x.q.size, x.q.as)); });
route("get", "/api/runs/:id/sign-sheet", { perm: "wage.read" }, async (x) => {
  const run = await x.db.wageRun.findUnique({ where: { id: x.p.id! } });
  if (!run) throw notFound();
  const rows = (await x.db.wageSlip.findMany({ where: { runId: run.id } })).map((s) => ({ code: (s.worker as any).code, name: (s.worker as any).name, gross: Number(s.gross), cuts: Number(s.cuts), loanCut: Number(s.loanCut), prior: Number(s.prior), net: Number(s.net) })).sort((a, b) => (a.code < b.code ? -1 : 1));
  const name = (await letterhead(x)).name;
  return new After(async () => pdfResponse(await pdf(signSheetHtml(name, `${d(run.from)} থেকে ${d(run.to)}`, rows), { landscape: true }), "sign-sheet"));
});
const taka = (key: string, label: string): Col => ({ key, label, kind: "taka", total: true });
const METHOD: Record<string, string> = { cash: "নগদ", bkash: "বিকাশ", nagad: "নগদ (MFS)", rocket: "রকেট", bank: "ব্যাংক" };
route("get", "/api/runs/:id/sheet", { perm: "wage.read", q: z.object({ format: z.enum(["pdf", "xlsx"]).default("xlsx") }) }, async (x) => {
  const run = await x.db.wageRun.findUnique({ where: { id: x.p.id! } });
  if (!run) throw notFound();
  const rows = (await x.db.wageSlip.findMany({ where: { runId: run.id } })).map((s) => ({ code: (s.worker as any).code, name: (s.worker as any).name, designation: (s.worker as any).designation, present: (s.attendance as any).present, gross: s.gross, prior: s.prior, cuts: s.cuts, loanCut: s.loanCut, net: s.net, paid: s.paid, left: Number(s.net) - Number(s.paid) })).sort((a, b) => (a.code < b.code ? -1 : 1));
  const s: Sheet = { factory: (await letterhead(x)).name, title: "মজুরি শিট", sub: `${d(run.from)} থেকে ${d(run.to)}`, rows, cols: [{ key: "code", label: "কোড" }, { key: "name", label: "নাম" }, { key: "designation", label: "পদ" }, { key: "present", label: "উপস্থিত", kind: "int" }, taka("gross", "মোট আয়"), taka("prior", "আগের পাওনা"), taka("cuts", "কর্তন"), taka("loanCut", "কিস্তি"), taka("net", "হাতে পাবে"), taka("paid", "দেওয়া"), taka("left", "বাকি")] };
  return new After(() => sheetResponse(s, x.q.format, "wage-sheet"));
});
/** বিকাশ/নগদ/রকেট/ব্যাংকে পাঠানোর ফাইল: শুধু ঠিক নম্বরগুলো */
route("get", "/api/runs/:id/pay-file", { perm: "wage.pay", q: z.object({ method: z.enum(["bkash", "nagad", "rocket", "bank"]) }) }, async (x) => {
  const l = await payList(x, x.p.id!, x.q.method);
  await x.audit("export", "PayFile", x.p.id!, null, { method: x.q.method, count: l.ok.length });
  const s: Sheet = { factory: (await letterhead(x)).name, title: `${METHOD[x.q.method]} পেমেন্ট তালিকা`, rows: l.ok, cols: [{ key: "number", label: "নম্বর" }, { key: "send", label: "টাকা", kind: "taka", total: true }, { key: "code", label: "কোড" }, { key: "name", label: "নাম" }] };
  return new After(() => sheetResponse(s, "xlsx", "payment-list"));
});

/** ---------- পরিচয়পত্র ও নিয়োগপত্র ---------- */
route("get", "/api/print/cards", { perm: "worker.write", q: z.object({ ids: z.string().max(8000).optional() }) }, async (x) => {
  const list = await x.db.worker.findMany({ where: { status: "active", ...(x.q.ids ? { id: { in: x.q.ids.split(",") } } : {}) }, orderBy: { code: "asc" }, take: 200 });
  if (!list.length) throw notFound();
  const files = x.can("photo.read") ? new Map((await x.db.storedFile.findMany({ where: { id: { in: list.map((w) => w.photoFile).filter(Boolean) as string[] } } })).map((f) => [f.id, f])) : new Map();
  if (files.size) await x.db.privateView.createMany({ data: list.filter((w) => w.photoFile && files.has(w.photoFile)).map((w) => ({ by: x.me.memberId, byName: x.me.name, workerId: w.id, field: "photo" })) as any });
  const f = await letterhead(x);
  return new After(async () => {
    const cards = await Promise.all(list.map(async (w) => { const p = w.photoFile && files.get(w.photoFile); return { code: w.code, name: w.name, designation: w.designation, joinDate: w.joinDate, photo: p ? `data:${p.mime};base64,${(await getRaw(p.path)).toString("base64")}` : null, qr: await QRCode.toDataURL("KW:" + w.id, { margin: 0, width: 240 }) }; }));
    return pdfResponse(await pdf(cardsHtml(f, cards), { numbers: false }), "id-cards");
  });
});
const KINDS: Record<string, string> = { permanent: "স্থায়ী", probation: "শিক্ষানবিশ", temporary: "অস্থায়ী", seasonal: "মৌসুমি", substitute: "বদলি", home: "বাসায় বসে কাজ" };
const CYCLES: Record<string, string> = { weekly: "সাপ্তাহিক", half: "১৫ দিন", monthly: "মাসিক" };
const WAGES: Record<string, string> = { piece: "পিস রেট (রেট কার্ড অনুযায়ী)", daily: "দৈনিক", hourly: "ঘণ্টা", monthly: "মাসিক", mixed: "মাসিক + পিস রেট" };
route("get", "/api/workers/:id/letter", { perm: "worker.write" }, async (x) => {
  const w = await x.db.worker.findUnique({ where: { id: x.p.id! } });
  if (!w) throw notFound();
  const s = await x.db.wageStructure.findFirst({ where: { workerId: w.id }, orderBy: [{ from: "desc" }, { createdAt: "desc" }] });
  const parts = s ? ([["মূল মজুরি", s.basic], ["মহার্ঘ ভাতা", s.da], ["বাড়িভাড়া", s.houseRent], ["চিকিৎসা", s.medical], ["যাতায়াত", s.transport], ["খাদ্য", s.food], ["দৈনিক", s.dailyRate], ["ঘণ্টাপ্রতি", s.hourlyRate]] as const).filter(([, v]) => Number(v ?? 0)).map(([l, v]) => `${l} ${formatTaka(Number(v))}`).join(", ") : "";
  const { law } = await settingsOf(x.db, x.me.factoryId), f = await letterhead(x);
  return new After(async () => pdfResponse(await pdf(letterHtml(f, { ...w, kindName: KINDS[w.kind], cycleName: CYCLES[w.payCycle] }, [WAGES[w.wageType], parts].filter(Boolean).join("; "), { days: law.payDeadlineDays }), { numbers: false }), "letter"));
});

/** ---------- রেজিস্টার ---------- */
const text = (key: string, label: string): Col => ({ key, label }), date = (key: string, label: string): Col => ({ key, label, kind: "date" }), int = (key: string, label: string, total = false): Col => ({ key, label, kind: "int", total });
const LEAVES: Record<string, string> = { casual: "নৈমিত্তিক", sick: "অসুস্থতা", annual: "বার্ষিক", maternity: "প্রসূতি", unpaid: "বিনা বেতনে" };
export const REGISTERS: Record<string, { title: string; cols: Col[]; rows(x: Ctx, from: string, to: string, who: Map<string, any>): Promise<any[]> }> = {
  worker: { title: "শ্রমিক রেজিস্টার", cols: [text("code", "কোড"), text("name", "নাম"), text("designation", "পদ"), text("grade", "গ্রেড"), text("kindName", "ধরন"), date("birthDate", "জন্মতারিখ"), date("joinDate", "যোগদান"), date("leaveDate", "চাকরি শেষ")], rows: async (_x, _f, to, who) => [...who.values()].filter((w) => w.joinDate <= to).map((w) => ({ ...w, kindName: KINDS[w.kind] })) },
  wage: { title: "মজুরি রেজিস্টার", cols: [date("to", "মেয়াদ শেষ"), text("code", "কোড"), text("name", "নাম"), taka("gross", "মোট আয়"), taka("prior", "আগের পাওনা"), taka("cuts", "কর্তন"), taka("loanCut", "কিস্তি"), taka("net", "হাতে পাবে"), taka("paid", "দেওয়া")], rows: async (x, from, to) => { const runs = new Map((await x.db.wageRun.findMany({ where: { to: { gte: from, lte: to }, status: { in: ["approved", "part_paid", "paid", "locked"] } } })).map((r) => [r.id, r])); return (await x.db.wageSlip.findMany({ where: { runId: { in: [...runs.keys()] } } })).map((s) => ({ ...s, to: runs.get(s.runId)!.to, code: (s.worker as any).code, name: (s.worker as any).name })).sort((a, b) => (a.to + a.code < b.to + b.code ? -1 : 1)); } },
  advance: { title: "অগ্রিম রেজিস্টার", cols: [date("date", "তারিখ"), text("code", "কোড"), text("name", "নাম"), text("kindName", "বিবরণ"), taka("given", "দেওয়া"), taka("back", "শোধ")], rows: async (x, from, to, who) => { const loans = new Map((await x.db.loan.findMany({ select: { id: true, workerId: true } })).map((l) => [l.id, l.workerId])); const N: Record<string, string> = { given: "অগ্রিম", opening: "পুরোনো খাতা", instalment: "মজুরি থেকে কিস্তি", repaid: "নগদে ফেরত" }; return (await x.db.ledgerEntry.findMany({ where: { book: "advance", date: { gte: from, lte: to } }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] })).map((l) => { const w = who.get(loans.get(l.subjectId) ?? ""), a = Number(l.amount); return { date: l.date, code: w?.code, name: w?.name, kindName: N[l.kind] ?? "সংশোধন", given: a > 0 ? a : null, back: a < 0 ? -a : null }; }); } },
  fine: { title: "জরিমানা ও কর্তন রেজিস্টার", cols: [date("date", "তারিখ"), text("code", "কোড"), text("name", "নাম"), text("label", "কর্তন"), text("reason", "কারণ"), text("statement", "শ্রমিকের বক্তব্য"), taka("amount", "টাকা")], rows: async (x, from, to, who) => (await x.db.wageCut.findMany({ where: { status: "approved", date: { gte: from, lte: to } }, orderBy: { date: "asc" } })).map((c) => ({ ...c, ...pick(who.get(c.workerId)) })) },
  leave: { title: "ছুটি রেজিস্টার", cols: [text("code", "কোড"), text("name", "নাম"), text("typeName", "ছুটি"), date("from", "শুরু"), date("to", "শেষ"), int("days", "দিন", true)], rows: async (x, from, to, who) => (await x.db.leaveRequest.findMany({ where: { status: "approved", from: { lte: to }, to: { gte: from } }, orderBy: { from: "asc" } })).map((l) => ({ ...l, typeName: LEAVES[l.type], ...pick(who.get(l.workerId)) })) },
  overtime: { title: "ওভারটাইম রেজিস্টার", cols: [date("date", "তারিখ"), text("code", "কোড"), text("name", "নাম"), int("otMin", "ওভারটাইম (মিনিট)", true)], rows: async (x, from, to, who) => (await x.db.attendance.findMany({ where: { otMin: { gt: 0 }, date: { gte: from, lte: to } }, orderBy: { date: "asc" } })).map((a) => ({ ...a, ...pick(who.get(a.workerId)) })) },
  attendance: { title: "হাজিরা রেজিস্টার", cols: [text("code", "কোড"), text("name", "নাম"), int("present", "উপস্থিত", true), int("half", "আধা দিন", true), int("absent", "অনুপস্থিত", true), int("leave", "ছুটি", true), int("late", "দেরি", true), int("otMin", "ওভারটাইম (মিনিট)", true)], rows: async (x, from, to, who) => [...Map.groupBy(await x.db.attendance.findMany({ where: { date: { gte: from, lte: to } } }), (a) => a.workerId)].map(([id, a]) => { const n = (s: string) => a.filter((r) => r.status === s).length; return { ...pick(who.get(id)), present: n("present"), half: n("half"), absent: n("absent"), leave: n("leave"), late: a.filter((r) => r.lateMin > 0).length, otMin: a.reduce((s, r) => s + r.otMin, 0) }; }).sort((a, b) => (a.code < b.code ? -1 : 1)) },
};
const pick = (w: any) => ({ code: w?.code ?? "", name: w?.name ?? "" });
route("get", "/api/registers/:kind", { perm: "wage.read", q: z.object({ from: zDate, to: zDate, format: z.enum(["json", "pdf", "xlsx"]).default("json") }) }, async (x) => {
  const r = REGISTERS[x.p.kind!];
  if (!r) throw notFound();
  if (x.q.to < x.q.from || x.q.to > addMonths(x.q.from, 13)) throw bad("একবারে এক বছরের বেশি নয়। তারিখ ছোট করুন।", "At most one year at a time.");
  const who = new Map((await x.db.worker.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true, designation: true, grade: true, kind: true, birthDate: true, joinDate: true, leaveDate: true } })).map((w) => [w.id, w]));
  const rows = await r.rows(x, x.q.from, x.q.to, who);
  const s: Sheet = { factory: (await letterhead(x)).name, title: r.title, sub: `${d(x.q.from)} থেকে ${d(x.q.to)}`, cols: r.cols, rows };
  return x.q.format === "json" ? sheetResponse(s, "json", "") : new After(() => sheetResponse(s, x.q.format, x.p.kind!));
});

/** ---------- শেয়ার: wa.me-তে শুধু ছোট বার্তা ও লিংক ---------- */
route("post", "/api/share", { body: z.object({ kind: z.enum(["slip", "invoice", "delivery", "quotation"]), id: zId, days: z.number().int().min(1).max(90).default(30) }) }, async (x) => {
  const { kind, id } = x.body;
  x.need(kind === "slip" ? "wage.read" : "sales.read");
  const found = kind === "slip" ? await x.db.wageSlip.count({ where: { id } }) : kind === "invoice" ? await x.db.invoice.count({ where: { id } }) : kind === "delivery" ? await x.db.delivery.count({ where: { id } }) : await x.db.quotation.count({ where: { id } });
  if (!found) throw notFound();
  const t = token(24);
  await db.platform.publicLink.create({ data: { factoryId: x.me.factoryId, tokenHash: hash(t), kind, targetId: id, expiresAt: new Date(x.now + x.body.days * 86_400_000) } });
  await x.audit("share", kind, id);
  return { url: `${config.appUrl}/s#${t}` };
});

/** ---------- পুরো কারখানার ডেটা এক ফাইলে ---------- */
const SKIP = new Set(["SyncResult", "Counter", "Balance", "AttendanceEvent", "Notification", "AiDraft"]);
route("get", "/api/export/all", { perm: "export.all", readonlyOk: true, anyClient: true, timeout: 120_000 }, async (x) => {
  await limit("export|" + x.me.factoryId, 6, 3600);
  const { TENANT_TABLES } = await import("@k/db");
  const sheets: { name: string; rows: any[] }[] = [];
  for (const t of TENANT_TABLES) {
    if (SKIP.has(t)) continue;
    const rows = await (x.db as any)[t[0]!.toLowerCase() + t.slice(1)].findMany({ orderBy: { createdAt: "asc" } });
    if (rows.length) sheets.push({ name: t, rows: rows.map(({ factoryId: _f, pinHash: _p, pushToken: _t, ...r }: any) => Object.fromEntries(Object.entries(r).map(([k, v]) => (k.endsWith("Enc") ? [k.slice(0, -3), open(v as string | null)] : [k, typeof v === "bigint" ? Number(v) : v instanceof Date ? v.toISOString() : v !== null && typeof v === "object" ? JSON.stringify(v) : v])))) });
  }
  const ws = await x.db.worker.findMany({ select: { id: true } });
  await x.db.privateView.createMany({ data: ws.map((w) => ({ by: x.me.memberId, byName: x.me.name, workerId: w.id, field: "export" })) as any });
  await x.audit("export_all", "Factory", x.me.factoryId);
  return new After(async () => {
    const { default: ExcelJS } = await import("exceljs");
    const wb = new ExcelJS.Workbook(), info = wb.addWorksheet("পড়ুন");
    info.addRows([["টাকার ঘর পয়সায় (÷১০০), শেষে M থাকলে ÷১০০০, শেষে E4 থাকলে ÷১০,০০০"], ["প্রতিটি পাতা এক একটি তালিকা; id দিয়ে মেলানো যায়"]]);
    for (const s of sheets) { const w = wb.addWorksheet(s.name), keys = Object.keys(s.rows[0]); w.addRow(keys).font = { bold: true }; for (const r of s.rows) w.addRow(keys.map((k) => (typeof r[k] === "string" && /^[=+@]/.test(r[k]) ? "'" + r[k] : r[k]))); }
    return new Response(new Uint8Array(await wb.xlsx.writeBuffer()) as any, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="factory-data.xlsx"`, "Cache-Control": "private, no-store" } });
  });
});
export { hasFeature };
