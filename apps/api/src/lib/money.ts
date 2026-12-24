import type { Ctx } from "./http.ts";
import { notFound } from "./http.ts";
import { defaultAccount, openPeriod, post } from "./ledger.ts";
/** party খাতা: ধনাত্মক = তিনি আমাদের দেবেন, ঋণাত্মক = আমরা তাঁকে দেব। ক্রেতা, সাপ্লায়ার, বাইরের কারিগর সবাই এক খাতায়। */
export async function partyMoney(x: Ctx, o: { partyId: string; dir: "in" | "out"; amount: number; accountId?: string | null; date: string; kind: string; refType: string; refId: string | null; note?: string | null }) {
  if (!o.amount) return;
  await openPeriod(x, o.date);
  const party = await x.db.party.findUnique({ where: { id: o.partyId } });
  if (!party) throw notFound();
  const accountId = o.accountId ?? (await defaultAccount(x.db)), s = o.dir === "in" ? 1 : -1, r = { date: o.date, kind: o.kind, refType: o.refType, refId: o.refId };
  await post(x.db, x.me.memberId, [{ ...r, book: "cash", subjectId: accountId, amount: s * o.amount, note: o.note ?? party.name }, { ...r, book: "party", subjectId: o.partyId, amount: -s * o.amount, note: o.note }]);
}
/** নগদ খরচ: Expense সারি ও ক্যাশ খাতা একসঙ্গে */
export async function spend(x: Ctx, o: { date: string; category: string; amount: number; accountId?: string | null; partyId?: string | null; overhead?: boolean; lotId?: string | null; note?: string | null }) {
  await openPeriod(x, o.date);
  const accountId = o.accountId ?? (await defaultAccount(x.db));
  const e = await x.db.expense.create({ data: { date: o.date, category: o.category, amount: o.amount, accountId, partyId: o.partyId, overhead: o.overhead ?? true, lotId: o.lotId, note: o.note } as any });
  await post(x.db, x.me.memberId, [{ book: "cash", subjectId: accountId, date: o.date, amount: -o.amount, kind: "expense", refType: "Expense", refId: e.id, note: o.note }]);
  return e;
}
/** একটি কাগজের (কেনা, বিল, খরচ) সব ledger লেখার উল্টো লেখা; আগে উল্টানো হলে আবার নয় */
export async function undoLedger(x: Ctx, refType: string, refId: string, date: string, note: string) {
  const rows = await x.db.ledgerEntry.findMany({ where: { refType, refId } }), done = new Set(rows.map((r) => r.correctsId).filter(Boolean));
  await post(x.db, x.me.memberId, rows.filter((r) => !r.correctsId && !done.has(r.id)).map((r) => ({ book: r.book as any, subjectId: r.subjectId, date, amount: -Number(r.amount), kind: r.kind, refType, refId, correctsId: r.id, note })));
}
