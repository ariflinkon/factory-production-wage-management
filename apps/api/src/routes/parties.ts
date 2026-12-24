import { randomUUID } from "node:crypto";
import { z } from "zod";
import { bad, notFound, route, zDate, zId, zMoney } from "../lib/http.ts";
import { open, seal } from "../lib/crypto.ts";
import { balances } from "../lib/ledger.ts";
import { partyMoney } from "../lib/money.ts";

const KIND = z.enum(["buyer", "supplier", "contractor"]);
const zParty = z.object({ kind: KIND, name: z.string().trim().min(1, "নাম লিখুন।").max(120), phone: z.string().trim().max(20).nullish(), address: z.string().max(300).nullish(), creditLimit: zMoney.nullish(), active: z.boolean().default(true) });
/** স্টোরকিপার ও সুপারভাইজার শুধু নাম পায়; টাকা ও ফোন নয় */
route("get", "/api/parties", { perm: ["sales.read", "stock.read", "production.read"], q: z.object({ kind: KIND.optional() }) }, async (x) => {
  const list = await x.db.party.findMany({ where: { ...(x.q.kind ? { kind: x.q.kind } : {}) }, orderBy: { name: "asc" } });
  if (!x.can("sales.read")) return list.map((p) => ({ id: p.id, name: p.name, kind: p.kind, active: p.active }));
  const b = await balances(x.db, "party");
  return list.map(({ phoneEnc, ...p }) => ({ ...p, phone: open(phoneEnc), balance: b.get(p.id) ?? 0 }));
});
const data = ({ phone, ...b }: any) => ({ ...b, ...(phone !== undefined ? { phoneEnc: phone ? seal(phone) : null } : {}) });
const safe = ({ phone, ...b }: any) => ({ ...b, ...(phone ? { phone: "•••" } : {}) });
route("post", "/api/parties", { perm: ["sales.write", "stock.write"], body: zParty }, async (x) => {
  if (!x.can("sales.write") && x.body.kind !== "supplier") x.need("sales.write");
  const p = await x.db.party.create({ data: data(x.body) }); await x.audit("create", "Party", p.id, null, safe(x.body)); return { id: p.id, name: p.name, kind: p.kind };
});
route("put", "/api/parties/:id", { perm: "sales.write", body: zParty.partial() }, async (x) => {
  const old = await x.db.party.findUnique({ where: { id: x.p.id! } }); if (!old) throw notFound();
  await x.db.party.update({ where: { id: old.id }, data: data(x.body) }); await x.audit("update", "Party", old.id, { name: old.name, creditLimit: old.creditLimit, active: old.active }, safe(x.body));
});
/** খাতা: প্রতিটি লেনদেন ও চলতি বাকি, শেষ অঙ্ক = ledger-এর ব্যালান্স */
route("get", "/api/parties/:id", { perm: "sales.read" }, async (x) => {
  const p = await x.db.party.findUnique({ where: { id: x.p.id! } }); if (!p) throw notFound();
  const rows = await x.db.ledgerEntry.findMany({ where: { book: "party", subjectId: p.id }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] });
  let run = 0; const { phoneEnc, ...rest } = p;
  return { ...rest, phone: open(phoneEnc), rows: rows.map((r) => ({ id: r.id, date: r.date, kind: r.kind, amount: Number(r.amount), balance: (run += Number(r.amount)), note: r.note, refType: r.refType, refId: r.refId, corrects: !!r.correctsId })).reverse(), balance: run };
});
route("post", "/api/parties/:id/money", { perm: "sales.write", body: z.object({ dir: z.enum(["in", "out"]), amount: zMoney.min(1, "টাকার অঙ্ক লিখুন।"), date: zDate, accountId: zId.nullish(), note: z.string().max(200).nullish() }) }, async (x) => {
  if (x.body.date > x.today) throw bad("সামনের তারিখে টাকা লেখা যায় না।", "The date is in the future.");
  await partyMoney(x, { ...x.body, partyId: x.p.id!, kind: x.body.dir === "in" ? "received" : "paid", refType: "PartyMoney", refId: randomUUID() });
  await x.audit("money", "Party", x.p.id!, null, { dir: x.body.dir, amount: x.body.amount, date: x.body.date });
});
