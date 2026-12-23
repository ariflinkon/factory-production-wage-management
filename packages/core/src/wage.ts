import { allocate, amountOf, type Paisa, type QtyM, type RateE4 } from "./number.ts";
import { weekStartOf } from "./dates.ts";
import { instalmentAllowed, type LawSettings } from "./law.ts";

export interface Slab { upToM: QtyM | null; rateE4: RateE4 }
export type SlabBasis = "day" | "week" | "period";
export interface RateCard { id: string; productId: string; stepId: string; size: string | null; grade: string | null; from: string; rateE4: RateE4; slabs: Slab[] | null; slabBasis: SlabBasis }
export interface WorkRow { id: string; date: string; productId: string; stepId: string; size: string | null; qtyM: QtyM; rateE4?: RateE4 | null }
export interface Period { from: string; to: string; weekStart: number }
export interface PieceGroup { productId: string; stepId: string; size: string | null; rateE4: RateE4; qtyM: QtyM; amount: Paisa; cardId: string; days: number }

/** সাইজ মিলা গ্রেড মিলার চেয়ে নির্দিষ্ট; সমান হলে সবচেয়ে নতুন কার্যকর তারিখ */
export function pickRate(cards: readonly RateCard[], q: { productId: string; stepId: string; size: string | null; grade: string | null; date: string }): RateCard | null {
  let best: RateCard | null = null, score = -1;
  for (const c of cards) {
    if (c.productId !== q.productId || c.stepId !== q.stepId || c.from > q.date) continue;
    if ((c.size !== null && c.size !== q.size) || (c.grade !== null && c.grade !== q.grade)) continue;
    const s = (c.size !== null ? 2 : 0) + (c.grade !== null ? 1 : 0);
    if (s > score || (s === score && best && c.from > best.from)) { best = c; score = s; }
  }
  return best;
}

export function slabSplit(qtyM: QtyM, slabs: readonly Slab[]): { qtyM: QtyM; rateE4: RateE4 }[] {
  const sign = qtyM < 0 ? -1 : 1;
  let left = Math.abs(qtyM), start = 0;
  const out: { qtyM: QtyM; rateE4: RateE4 }[] = [];
  for (const s of slabs) {
    if (left <= 0) break;
    const take = s.upToM === null ? left : Math.min(left, s.upToM - start);
    if (take > 0) { out.push({ qtyM: sign * take, rateE4: s.rateE4 }); left -= take; }
    start = s.upToM ?? start;
  }
  if (left > 0 && slabs.length) out.push({ qtyM: sign * left, rateE4: slabs.at(-1)!.rateE4 });
  return out;
}

/** একই পণ্য + ধাপ + সাইজ + রেটের পিস আগে যোগ হয়, তারপর একবার round। রেট না থাকলে unpriced-এ, কখনো ৳০ নয়। */
export function earnFromWork(rows: readonly WorkRow[], cards: readonly RateCard[], grade: string | null, period: Period): { groups: PieceGroup[]; unpriced: WorkRow[] } {
  const byKey = new Map<string, RateCard[]>();
  for (const c of cards) { const k = c.productId + "|" + c.stepId; (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(c); }
  const groups = new Map<string, PieceGroup & { dates: Set<string> }>();
  const buckets = new Map<string, { card: RateCard; row: WorkRow; qtyM: number; dates: Set<string> }>();
  const unpriced: WorkRow[] = [];
  const add = (r: WorkRow, qtyM: number, rateE4: number, cardId: string, dates: Iterable<string>) => {
    const k = `${r.productId}|${r.stepId}|${r.size ?? ""}|${rateE4}`;
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { productId: r.productId, stepId: r.stepId, size: r.size, rateE4, qtyM: 0, amount: 0, cardId, days: 0, dates: new Set() }));
    g.qtyM += qtyM;
    for (const d of dates) g.dates.add(d);
  };
  for (const r of rows) {
    if (r.rateE4 != null) { add(r, r.qtyM, r.rateE4, "fixed", [r.date]); continue; }
    const card = pickRate(byKey.get(r.productId + "|" + r.stepId) ?? [], { ...r, grade });
    if (!card) { unpriced.push(r); continue; }
    if (!card.slabs?.length) { add(r, r.qtyM, card.rateE4, card.id, [r.date]); continue; }
    const at = card.slabBasis === "day" ? r.date : card.slabBasis === "week" ? weekStartOf(r.date, period.weekStart) : period.from;
    const k = `${card.id}|${r.size ?? ""}|${at}`;
    const b = buckets.get(k);
    if (b) { b.qtyM += r.qtyM; b.dates.add(r.date); } else buckets.set(k, { card, row: r, qtyM: r.qtyM, dates: new Set([r.date]) });
  }
  for (const b of buckets.values()) for (const part of slabSplit(b.qtyM, b.card.slabs!)) add(b.row, part.qtyM, part.rateE4, b.card.id, b.dates);
  return { groups: [...groups.values()].map(({ dates, ...g }) => ({ ...g, days: dates.size, amount: amountOf(g.qtyM, g.rateE4) })), unpriced };
}

export const splitTeam = (total: Paisa, members: { code: string; weight: number }[]): Paisa[] => allocate(total, members);

export type LineKind = "piece" | "team" | "time" | "monthly" | "allowance" | "overtime" | "bonus" | "idle" | "correction" | "late" | "leave" | "benefit" | "absence" | "fine" | "damage" | "other_cut" | "pf";
export interface SlipLine { kind: LineKind; label: string; amount: Paisa; qtyM?: number; rateE4?: number; how?: string; ref?: string }
export interface LoanInput { id: string; balance: Paisa; instalment: Paisa; paused?: boolean }
export interface SlipResult { gross: Paisa; cuts: Paisa; priorBalance: Paisa; loanCuts: { id: string; amount: Paisa; balanceAfter: Paisa }[]; net: Paisa; carry: Paisa; postponed: Paisa }

/**
 * আয় + আগের বাকি − কর্তন − অগ্রিমের কিস্তি। হাতে পাওনা ঋণাত্মক হলে ৳০, বাকিটা carry-তে পরের মেয়াদে।
 * কিস্তি কাটে আইনের সীমা ও হাতে থাকা টাকার মধ্যে; যেটুকু কাটা গেল না তা অগ্রিমেই থাকে।
 */
export function computeSlip(i: { earnings: SlipLine[]; deductions: SlipLine[]; priorBalance: Paisa; loans: LoanInput[]; law: LawSettings }): SlipResult {
  const gross = i.earnings.reduce((s, l) => s + l.amount, 0);
  const cuts = i.deductions.reduce((s, l) => s + l.amount, 0);
  let hand = i.priorBalance + gross - cuts;
  const wage = i.earnings.filter((l) => l.kind !== "correction" && l.kind !== "late").reduce((s, l) => s + l.amount, 0);
  let room = Math.min(instalmentAllowed(wage, i.law), Math.max(0, hand));
  const loanCuts: SlipResult["loanCuts"] = [];
  let postponed = 0;
  for (const l of i.loans) {
    if (l.paused || l.balance <= 0) continue;
    const want = Math.min(l.instalment, l.balance);
    const amount = Math.min(want, room);
    postponed += want - amount;
    if (amount <= 0) continue;
    room -= amount; hand -= amount;
    loanCuts.push({ id: l.id, amount, balanceAfter: l.balance - amount });
  }
  return { gross, cuts, priorBalance: i.priorBalance, loanCuts, net: Math.max(0, hand), carry: Math.min(0, hand), postponed };
}

/** নগদের জন্য কয়টি নোট */
export function notesNeeded(amounts: readonly Paisa[], notes: readonly number[] = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1]): { note: number; count: number }[] {
  const count = new Map(notes.map((n) => [n, 0]));
  for (const a of amounts) { let t = Math.floor(a / 100); for (const n of notes) { const c = Math.floor(t / n); count.set(n, count.get(n)! + c); t -= c * n; } }
  return notes.map((note) => ({ note, count: count.get(note)! })).filter((x) => x.count > 0);
}
export const roundCash = (p: Paisa, mode: "exact" | "taka" | "five"): Paisa => (mode === "exact" ? p : p - (p % (mode === "taka" ? 100 : 500)));
