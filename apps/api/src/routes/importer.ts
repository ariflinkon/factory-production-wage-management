import { z } from "zod";
import ExcelJS from "exceljs";
import { bijoyToUnicode, isBijoyFont, isDate, looksBijoy, parseDecimal, toLatin } from "@k/core";
import { After, bad, conflict, Fail, notFound, route, zDate, zId, type Ctx } from "../lib/http.ts";
import { saveWorker, zWorker } from "./workers.ts";
import { balances, post } from "../lib/ledger.ts";
import { xlsx, xlsxResponse } from "../print/table.ts";

/** ঘরের ফন্ট বিজয়ের হলে, বা লেখায় বিজয়ের চিহ্ন থাকলে Unicode-এ। একই ঘরে দুই ফন্ট থাকলে টুকরো টুকরো করে। */
function cellText(c: ExcelJS.Cell): { v: string; bijoy: boolean } {
  let v: any = c.value, bijoy = false;
  if (v === null || v === undefined) return { v: "", bijoy };
  if (v instanceof Date) return { v: v.toISOString().slice(0, 10), bijoy };
  if (typeof v === "object" && "richText" in v) {
    const s = v.richText.map((r: any) => { const b = isBijoyFont(r.font?.name ?? c.font?.name) && !/[ঀ-৿]/.test(r.text); bijoy ||= b; return b ? bijoyToUnicode(r.text) : r.text; }).join("");
    return { v: s.trim(), bijoy };
  }
  if (typeof v === "object") v = "result" in v ? v.result : "text" in v ? v.text : "error" in v ? "" : "";
  if (typeof v === "number") return { v: String(Number(v.toFixed(6))), bijoy };
  const s = String(v ?? "").trim();
  if (s && !/[ঀ-৿]/.test(s) && !/^[\d.,/-]+$/.test(s) && (isBijoyFont(c.font?.name) || looksBijoy(s))) return { v: bijoyToUnicode(s).trim(), bijoy: true };
  return { v: s, bijoy };
}
export async function readSheet(file: string): Promise<{ rows: string[][]; bijoy: number }> {
  const bytes = Buffer.from(file.replace(/^data:[^,]*,/, ""), "base64");
  if (bytes.length > 5_000_000) throw new Fail(413, "FILE_BIG", "ফাইলটি বড়। ৫ MB-এর কম ফাইল দিন।", "The file is too large.");
  const rows: string[][] = []; let bijoy = 0;
  if (bytes.subarray(0, 2).toString() === "PK") {
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(bytes as any); } catch { throw bad("ফাইলটি খোলা যায়নি। Excel-এ .xlsx হিসেবে সেভ করে আবার দিন।", "The file could not be opened. Save it as .xlsx."); }
    const ws = wb.worksheets.find((w) => w.actualRowCount > 0);
    ws?.eachRow((r) => { if (rows.length > 2000) return; const out: string[] = []; for (let i = 1; i <= Math.min(ws.columnCount, 40); i++) { const t = cellText(r.getCell(i)); if (t.bijoy) bijoy++; out.push(t.v); } if (out.some(Boolean)) rows.push(out); });
  } else {
    const text = bytes.toString("utf8").replace(/^\uFEFF/, "");
    if (text.includes("\u0000")) throw bad("এটি Excel বা CSV ফাইল নয়।", "This is not an Excel or CSV file.");
    for (const l of text.split(/\r?\n/)) if (l.trim()) rows.push((l.match(/("(?:[^"]|"")*"|[^,\t]*)(?:[,\t]|$)/g) ?? []).slice(0, 41).map((c) => c.replace(/[,\t]$/, "").replace(/^"|"$/g, "").replace(/""/g, '"').trim()).map((s) => (looksBijoy(s) ? (bijoy++, bijoyToUnicode(s)) : s)).filter((_, i, a) => i < a.length - 1 || a[i] !== ""));
  }
  if (!rows.length) throw bad("ফাইলে কোনো লেখা নেই।", "The file is empty.");
  return { rows, bijoy };
}
const FIELDS: Record<string, RegExp> = {
  code: /কোড|code|^id$|আইডি/i, name: /নাম|name/i, mobile: /মোবাইল|mobile|phone|ফোন/i, nid: /nid|এনআইডি|জাতীয় পরিচয়/i, designation: /পদ|designation|post/i, grade: /গ্রেড|grade/i, team: /দল|লাইন|team|line|section/i, joinDate: /যোগ|join/i, birthDate: /জন্ম|birth|dob/i,
  wageType: /মজুরির ধরন|wage type|ধরন/i, basic: /মূল|basic/i, dailyRate: /দৈনিক|daily/i, oldAdvance: /অগ্রিম|advance|ঋণ/i, instalment: /কিস্তি|instal/i, oldDue: /বকেয়া|পাওনা|due/i,
};
const toDate = (s: string): string | null => {
  const t = toLatin(s).trim();
  if (isDate(t)) return t;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(t);
  if (m) { const y = m[3]!.length === 2 ? "20" + m[3] : m[3]; const d = `${y}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`; return isDate(d) ? d : null; }
  if (/^\d{5}$/.test(t)) return new Date(Date.UTC(1899, 11, 30) + Number(t) * 86_400_000).toISOString().slice(0, 10);
  return null;
};
const TYPES: [RegExp, string][] = [[/পিস|piece|উৎপাদন/i, "piece"], [/দৈনিক|daily|রোজ/i, "daily"], [/ঘণ্টা|ঘন্টা|hour/i, "hourly"], [/মিশ্র|mixed/i, "mixed"], [/মাস|month/i, "monthly"]];
route("post", "/api/import/read", { perm: "worker.write", body: z.object({ file: z.string().max(7_500_000) }) }, async (x) => {
  const f = await readSheet(x.body.file), head = f.rows[0]!;
  const used = new Set<number>(), map: Record<string, number | null> = {};
  for (const [k, re] of Object.entries(FIELDS)) { const i = head.findIndex((h, j) => !used.has(j) && re.test(h)); map[k] = i < 0 ? null : i; if (i >= 0) used.add(i); }
  return { columns: head, sample: f.rows.slice(1, 6), count: f.rows.length - 1, bijoy: f.bijoy, map };
});
route("post", "/api/import/workers", { perm: "worker.write", body: z.object({ file: z.string().max(7_500_000), name: z.string().max(120).default("Excel"), map: z.record(z.string(), z.number().int().nullable()), opening: zDate, joinDate: zDate.optional(), save: z.boolean().default(false), skipBad: z.boolean().default(false) }), timeout: 120_000 }, async (x) => {
  const b = x.body, { rows } = await readSheet(b.file);
  if (b.map.name === null || b.map.name === undefined) throw bad("কোন কলামে নাম আছে তা মেলান।", "Match the name column.");
  if (rows.length > 1001) throw bad("একবারে ১,০০০ জনের বেশি নয়। ফাইল ভাগ করুন।", "At most 1,000 rows at a time.");
  const teams = new Map((await x.db.team.findMany()).map((t) => [t.name.trim(), t.id]));
  const batch = b.save ? await x.db.importBatch.create({ data: { kind: "workers", file: b.name, rows: 0, by: x.me.memberId } as any }) : null;
  const out: any[] = [], created: string[] = [], seen = new Set<string>();
  const money = (s: string) => (s ? parseDecimal(s.replace(/টাকা|tk\.?|\/[-=]?$/gi, "").trim(), 2) : 0);
  for (const [i, r] of rows.slice(1).entries()) {
    const at = (k: string) => { const c = b.map[k]; return c === null || c === undefined ? "" : (r[c] ?? "").trim(); };
    const errors: string[] = [], warn: string[] = [];
    const join = at("joinDate") ? toDate(at("joinDate")) : (b.joinDate ?? b.opening), birth = at("birthDate") ? toDate(at("birthDate")) : null;
    if (!at("name")) errors.push("নাম নেই");
    if (at("joinDate") && !join) errors.push(`যোগদানের তারিখ পড়া যায়নি: ${at("joinDate")}`);
    if (at("birthDate") && !birth) errors.push(`জন্মতারিখ পড়া যায়নি: ${at("birthDate")}`);
    const [adv, inst, basic, day, due] = [money(at("oldAdvance")), money(at("instalment")), money(at("basic")), money(at("dailyRate")), money(at("oldDue"))];
    if ([adv, inst, basic, day, due].includes(null)) errors.push("টাকার ঘরে সংখ্যা নয়");
    const code = toLatin(at("code"));
    if (code && seen.has(code)) errors.push("ফাইলে একই কোড দুবার"); seen.add(code);
    const wageType = TYPES.find(([re]) => re.test(at("wageType")))?.[1] ?? (basic ? "monthly" : day ? "daily" : "piece");
    let mob = toLatin(at("mobile")).replace(/\D/g, ""); if (/^1\d{9}$/.test(mob)) mob = "0" + mob;
    const line = { row: i + 2, code, name: at("name"), mobile: mob, designation: at("designation"), team: at("team"), joinDate: join, wageType, oldAdvance: adv, oldDue: due, errors, warn };
    out.push(line);
    if (errors.length) continue;
    const data = { code: code || undefined, name: at("name"), mobile: mob || undefined, nid: toLatin(at("nid")).replace(/\D/g, "") || undefined, designation: at("designation") || undefined, grade: toLatin(at("grade")) || undefined, joinDate: join, birthDate: birth ?? undefined, wageType, payCycle: ["monthly", "mixed"].includes(wageType) ? "monthly" : "weekly", ...(basic || day ? { wage: { basic: basic || undefined, dailyRate: day || undefined } } : {}), oldAdvance: adv ? { amount: adv, instalment: inst || adv, date: b.opening } : undefined, oldDue: due ? { amount: due, date: b.opening } : undefined, confirm: ["nidHash", "mobileHash", "basic", "adolescent"] };
    // আগে দেখানো ও আসল সেভ একই পথে: SAVEPOINT-এর ভেতর সেভ করে, preview হলে ফিরিয়ে নেওয়া হয়
    await x.db.$executeRawUnsafe("SAVEPOINT person");
    try {
      const p = zWorker.safeParse(data);
      if (!p.success) throw bad(p.error.issues[0]!.message, "Invalid");
      let teamId = line.team ? teams.get(line.team) : undefined;
      if (line.team && !teamId && b.save) { teamId = (await x.db.team.create({ data: { name: line.team } as any })).id; teams.set(line.team, teamId); }
      const w = await saveWorker(x, { ...p.data, teamId }, undefined, batch ? { importId: batch.id } : {});
      for (const f of w.reviewFlags as string[]) warn.push(({ nidHash: "এই NID আগে আছে", mobileHash: "এই মোবাইল আগে আছে", basic: "মূল মজুরি নেই", adolescent: "বয়স ১৮-এর কম" } as Record<string, string>)[f] ?? f);
      if (b.save) { created.push(w.id); await x.db.$executeRawUnsafe("RELEASE SAVEPOINT person"); } else await x.db.$executeRawUnsafe("ROLLBACK TO SAVEPOINT person");
    } catch (e: any) {
      await x.db.$executeRawUnsafe("ROLLBACK TO SAVEPOINT person");
      errors.push(e instanceof Fail ? e.bn : e?.code === "P2002" ? "এই কোড আগেই আছে" : "সেভ করা যায়নি");
      if (!(e instanceof Fail) && e?.code !== "P2002") throw e;
    }
  }
  const wrong = out.filter((o) => o.errors.length);
  if (b.save && wrong.length && !b.skipBad) throw new Fail(422, "BAD_ROWS", `${wrong.length}টি সারিতে ভুল আছে। ঠিক করুন, বা ভুলগুলো বাদ দিয়ে তুলুন।`, `${wrong.length} rows have errors.`, { rows: wrong });
  if (batch) { await x.db.importBatch.update({ where: { id: batch.id }, data: { rows: created.length, created, errors: wrong as any } }); await x.audit("import", "ImportBatch", batch.id, null, { count: created.length, skipped: wrong.length }); }
  return { rows: out, good: out.length - wrong.length, bad: wrong.length, saved: created.length, batchId: batch?.id };
});
route("get", "/api/imports", { perm: "worker.write" }, async (x) => (await x.db.importBatch.findMany({ orderBy: { createdAt: "desc" }, take: 20 })).map(({ created: _c, ...r }) => r));
/** ভুল ফাইল ফেরানো: যাদের নামে কাজ বা হাজিরা শুরু হয়নি শুধু তারা; পুরোনো টাকার লাইন উল্টো এন্ট্রিতে শূন্য হয় */
route("post", "/api/imports/:id/undo", { perm: "worker.write" }, async (x) => {
  const b = await x.db.importBatch.findUnique({ where: { id: x.p.id! } });
  if (!b || b.status !== "done") throw notFound();
  const ids = b.created as string[];
  const used = (await x.db.workEntry.count({ where: { workerId: { in: ids } } })) + (await x.db.attendance.count({ where: { workerId: { in: ids } } })) + (await x.db.wageSlip.count({ where: { workerId: { in: ids } } }));
  if (used) throw conflict("এদের কারও কাজ বা হাজিরা লেখা শুরু হয়েছে। এখন ফেরানো যায় না; ভুল জন আলাদা করে ঠিক করুন।", "Work or attendance has started for some of them.");
  await undoPeople(x, ids);
  await x.db.importBatch.update({ where: { id: b.id }, data: { status: "undone" } });
  await x.audit("undo_import", "ImportBatch", b.id, null, { count: ids.length });
});
async function undoPeople(x: Ctx, ids: string[]) {
  const loans = await x.db.loan.findMany({ where: { workerId: { in: ids } } });
  const wage = await balances(x.db, "wage", ids), adv = await balances(x.db, "advance", loans.map((l) => l.id));
  const old = await x.db.ledgerEntry.findMany({ where: { subjectId: { in: [...ids, ...loans.map((l) => l.id)] }, correctsId: null } });
  await post(x.db, x.me.memberId, old.map((o) => ({ book: o.book as any, subjectId: o.subjectId, date: x.today, amount: -Number(o.amount), kind: "undo", refType: "ImportBatch", refId: o.refId, correctsId: o.id, note: "import ফেরানো" })));
  void wage; void adv;
  await x.db.loan.updateMany({ where: { id: { in: loans.map((l) => l.id) } }, data: { status: "cancelled" } });
  const keep = new Set(loans.map((l) => l.workerId));
  await x.db.wageStructure.deleteMany({ where: { workerId: { in: ids } } });
  await x.db.worker.deleteMany({ where: { id: { in: ids.filter((i) => !keep.has(i)) } } });
  for (const id of keep) { const w = await x.db.worker.findUniqueOrThrow({ where: { id } }); await x.db.worker.update({ where: { id }, data: { status: "removed", code: `${w.code}~${id.slice(0, 6)}`, nidEnc: null, nidHash: null, mobileEnc: null, mobileHash: null } }); }
}
route("get", "/api/import/sample", { perm: "worker.write" }, () => Promise.resolve(new After(async () => xlsxResponse(await xlsx([{ factory: "নমুনা: প্রথম দুই সারি মুছে নিন", title: "শ্রমিক", cols: ["কোড", "নাম", "মোবাইল", "পদ", "দল", "যোগদানের তারিখ", "মজুরির ধরন", "মূল মজুরি", "দৈনিক", "পুরোনো অগ্রিম", "কিস্তি", "বকেয়া পাওনা"].map((l, i) => ({ key: "c" + i, label: l })), rows: [{ c0: "101", c1: "রহিমা খাতুন", c2: "01700000000", c3: "অপারেটর", c4: "লাইন ১", c5: "01/01/2025", c6: "পিস", c9: "2000", c10: "500", c11: "0" }] }]), "sample"))));
export type { zId };
