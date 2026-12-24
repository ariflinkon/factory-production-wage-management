import { allocate, divRound, mulDiv, type Paisa } from "./number.ts";

export function consumption(i: { pieces: number; normM: number; issuedM: number; returnedM: number }) {
  const usedM = i.issuedM - i.returnedM, normM = i.pieces * i.normM;
  return { usedM, normM, excessM: Math.max(0, usedM - normM) };
}
export const totalCost = (c: { material: Paisa; wage: Paisa; subcontract: Paisa; overhead: Paisa }): Paisa => c.material + c.wage + c.subcontract + c.overhead;
export const costPerGoodPiece = (c: { material: Paisa; wage: Paisa; subcontract: Paisa; overhead: Paisa; good: number }): Paisa | null =>
  c.good > 0 ? divRound(BigInt(totalCost(c)), BigInt(c.good)) : null;
export const spreadOverhead = (total: Paisa, lots: { id: string; weight: number }[]): Map<string, Paisa> => {
  if (!lots.some((l) => l.weight > 0)) return new Map(lots.map((l) => [l.id, 0]));
  const a = allocate(total, lots.map((l) => ({ code: l.id, weight: l.weight })));
  return new Map(lots.map((l, i) => [l.id, a[i]!]));
};
/** সময়ের মজুরি লটে ভাগ। লটে লেখা সময় হাজিরার চেয়ে কম হলে বাকিটা "লটে না যাওয়া মজুরি"। */
export function unassignedWage(wage: Paisa, lots: { lotId: string; minutes: number }[], workedMinutes: number) {
  const used = lots.reduce((s, l) => s + l.minutes, 0);
  const base = Math.max(used, workedMinutes);
  const parts = allocate(wage, [...lots.map((l) => ({ code: l.lotId, weight: l.minutes })), { code: "~", weight: base - used }]);
  return { lots: lots.map((l, i) => ({ lotId: l.lotId, amount: parts[i]! })), unassigned: parts.at(-1)! };
}
export function quotePrice(cost: Paisa, pct: number, on: "cost" | "price"): { price: Paisa; profit: Paisa } | null {
  if (on === "price" && pct >= 100) return null;
  const bp = Math.round(pct * 100);
  const price = on === "cost" ? cost + mulDiv(cost, bp, 10_000) : mulDiv(cost, 10_000, 10_000 - bp);
  return { price, profit: price - cost };
}
/** চলমান গড়: মোট দাম ÷ মোট পরিমাণ অনুপাতে, শেষ অংশ বের হলে পুরো বাকি দাম বেরিয়ে যায় */
export function issueValue(stock: { qtyM: number; value: Paisa }, outM: number): Paisa {
  if (outM >= stock.qtyM) return stock.qtyM > 0 ? stock.value + (outM > stock.qtyM ? mulDiv(stock.value, outM - stock.qtyM, stock.qtyM) : 0) : 0;
  return mulDiv(stock.value, outM, stock.qtyM);
}
export function deliveryRisk(i: { remaining: number; dailyAvg: number; workingDaysLeft: number }): { needDays: number | null; late: boolean } {
  if (i.remaining <= 0) return { needDays: 0, late: false };
  if (i.dailyAvg <= 0) return { needDays: null, late: true };
  const needDays = Math.ceil(i.remaining / i.dailyAvg);
  return { needDays, late: needDays > i.workingDaysLeft };
}
export interface BomLine { materialId: string; qtyM: number; per: number }
/** `per` পিসে qtyM লাগে (আঠার মতো সামান্য মাল ১০০ পিসে লেখা যায়), সঙ্গে স্বাভাবিক অপচয় (১/১০০ শতাংশে) */
export const bomNeed = (l: Pick<BomLine, "qtyM" | "per">, piecesM: number, wasteBp = 0): number =>
  divRound(BigInt(l.qtyM) * BigInt(piecesM) * BigInt(10_000 + wasteBp), BigInt(l.per) * 10_000_000n);
/** চিহ্নসহ ভাগ: ওজনগুলোর চিহ্ন এক হলে অনুপাতে, নাহলে সবটা "কোনো লটে নয়" (null) */
export function splitSigned(total: Paisa, parts: { lotId: string | null; weight: number }[]): { lotId: string | null; amount: Paisa }[] {
  const live = parts.filter((p) => p.weight !== 0);
  if (!total) return [];
  if (!live.length || live.some((p) => p.weight > 0 !== live[0]!.weight > 0)) return [{ lotId: null, amount: total }];
  const a = allocate(Math.abs(total), live.map((p) => ({ code: p.lotId ?? "~", weight: Math.abs(p.weight) }))), s = total < 0 ? -1 : 1;
  return live.map((p, i) => ({ lotId: p.lotId, amount: s * a[i]! }));
}
export interface LabourInput {
  /** এই শ্রমিকের জন্য কারখানার মোট খরচ (ledger-এর অঙ্ক) */
  total: Paisa;
  /** পিস, দল ও চুক্তির আয় যে লটে হয়েছে; ওজন আনুমানিক হতে পারে, যোগফল নয় */
  direct: { amount: Paisa; parts: { lotId: string | null; weight: number }[] }[];
  /** সময়ের মজুরির জন্য মিনিট; lotId null মানে লটে না লেখা সময় */
  minutes: { lotId: string | null; weight: number }[];
}
/** এক শ্রমিকের মজুরি লটে ভাগ। যা দিয়েই ভাগ হোক, যোগফল ঠিক `total`; লটে না যাওয়া অংশ null-এ থাকে, হারায় না। */
export function shareLabour(i: LabourInput): { lotId: string | null; amount: Paisa }[] {
  const out = new Map<string | null, Paisa>(), add = (l: { lotId: string | null; amount: Paisa }[]) => l.forEach((r) => out.set(r.lotId, (out.get(r.lotId) ?? 0) + r.amount));
  for (const d of i.direct) add(splitSigned(d.amount, d.parts));
  const rest = i.total - i.direct.reduce((s, d) => s + d.amount, 0);
  // ভাতা, বোনাস, কর্তন: সময়ের হিসাব থাকলে সময়ে, নাহলে পিসের আয়ের অনুপাতে
  if (rest) { const by = i.minutes.some((m) => m.weight > 0) ? i.minutes : [...out].filter(([, a]) => a > 0).map(([lotId, a]) => ({ lotId, weight: a })); add(splitSigned(rest, by)); }
  return [...out].filter(([, a]) => a).map(([lotId, amount]) => ({ lotId, amount }));
}
/** এক দিনের কাজের মিনিট লটে ভাগ: লেখা মিনিট আগে, মিনিট না লেখা কাজ বাকি সময় পিসের অনুপাতে, যা থাকে তা লটের বাইরে */
export function dayMinutes(worked: number, work: { lotId: string; minutes: number | null; pieces: number }[]): { lotId: string | null; weight: number }[] {
  const given = work.reduce((s, w) => s + (w.minutes ?? 0), 0), loose = work.filter((w) => w.minutes === null && w.pieces > 0), left = Math.max(0, worked - given);
  const a = loose.length ? allocate(left, loose.map((w, i) => ({ code: String(i).padStart(4, "0"), weight: w.pieces }))) : [];
  return [...work.filter((w) => w.minutes).map((w) => ({ lotId: w.lotId as string | null, weight: w.minutes! })), ...loose.map((w, i) => ({ lotId: w.lotId as string | null, weight: a[i]! })), ...(loose.length || !left ? [] : [{ lotId: null, weight: left }])];
}
