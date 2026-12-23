import { mulDiv, type Paisa } from "./number.ts";
import { addMonths, dayCount } from "./dates.ts";

/** শুরুর মান। চালু অবস্থায় সুপার অ্যাডমিনের তারিখসহ সংস্করণ, তার ওপর কারখানার নিজের বদল বসে। */
export interface LawSettings {
  otDivisor: number; otMultiplierPct: number; pieceOtMode: "none" | "single" | "double";
  dayMinutes: number; dayMaxMinutes: number; weekMinutes: number; weekMaxMinutes: number; adolescentDayMinutes: number;
  payDeadlineDays: number; finalDeadlineDays: number;
  festivalDays: number; casualDays: number; sickDays: number; annualPerDays: number; annualPerDaysAdolescent: number; maternityDays: number;
  festivalBonusCount: number; festivalBonusMinMonths: number; festivalBonusMaxPctOfBasic: number;
  resignTiers: { minYears: number; days: number }[];
  finePct: number; advanceMaxMonths: number; instalmentNum: number; instalmentDen: number; instalmentMonths: number;
  minAge: number; adultAge: number; womenNightFrom: string; womenNightTo: string; providentFundWorkers: number;
}
export const DEFAULT_LAW: LawSettings = {
  otDivisor: 208, otMultiplierPct: 200, pieceOtMode: "none",
  dayMinutes: 480, dayMaxMinutes: 600, weekMinutes: 2880, weekMaxMinutes: 3600, adolescentDayMinutes: 300,
  payDeadlineDays: 7, finalDeadlineDays: 30,
  festivalDays: 13, casualDays: 10, sickDays: 14, annualPerDays: 14, annualPerDaysAdolescent: 14, maternityDays: 120,
  festivalBonusCount: 2, festivalBonusMinMonths: 12, festivalBonusMaxPctOfBasic: 100,
  resignTiers: [{ minYears: 1, days: 7 }, { minYears: 3, days: 15 }, { minYears: 10, days: 30 }],
  finePct: 10, advanceMaxMonths: 2, instalmentNum: 1, instalmentDen: 3, instalmentMonths: 12,
  minAge: 14, adultAge: 18, womenNightFrom: "22:00", womenNightTo: "06:00", providentFundWorkers: 100,
};

export function overtimePay(i: { basic: Paisa; da: Paisa; minutes: number; law: LawSettings; piece?: boolean }): Paisa {
  const pct = !i.piece ? i.law.otMultiplierPct : i.law.pieceOtMode === "none" ? 0 : i.law.pieceOtMode === "single" ? 100 : 200;
  return mulDiv((i.basic + i.da) * i.minutes, pct, i.law.otDivisor * 60 * 100);
}
export const instalmentAllowed = (wage: Paisa, law: LawSettings): Paisa => Math.floor((Math.max(0, wage) * law.instalmentNum) / law.instalmentDen);
export const fineAllowed = (wage: Paisa, law: LawSettings): Paisa => Math.floor((Math.max(0, wage) * law.finePct) / 100);

/** পূর্ণ বছর গুনে। ধারা ২৭(৪): ৩ বছর পর্যন্ত ৭ দিন, ৩ বছরের বেশি ১৫, ১০ বা বেশি ৩০ */
export function resignBenefit(i: { joined: string; left: string; dailyWage: Paisa; law: LawSettings }): { years: number; days: number; amount: Paisa } {
  let years = 0;
  while (addMonths(i.joined, (years + 1) * 12) <= i.left) years++;
  const past = (y: number) => (y === 3 ? addMonths(i.joined, 36) < i.left : addMonths(i.joined, y * 12) <= i.left);
  const tier = i.law.resignTiers.filter((t) => past(t.minYears)).at(-1);
  const days = tier ? tier.days * years : 0;
  return { years, days, amount: days * i.dailyWage };
}
export function hoursWarnings(i: { dayMinutes: number; weekMinutes: number; adolescent: boolean; law: LawSettings }): ("day" | "week" | "adolescent")[] {
  const w: ("day" | "week" | "adolescent")[] = [];
  if (i.dayMinutes > i.law.dayMaxMinutes) w.push("day");
  if (i.weekMinutes > i.law.weekMaxMinutes) w.push("week");
  if (i.adolescent && i.dayMinutes > i.law.adolescentDayMinutes) w.push("adolescent");
  return w;
}
export function overlapsNight(start: string, end: string, law: LawSettings): boolean {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const [s, e0, n, x] = [m(start), m(end), m(law.womenNightFrom), m(law.womenNightTo) + 1440];
  const e = e0 <= s ? e0 + 1440 : e0;
  return (s < x && e > n) || s < x - 1440;
}
export const prorate = (amount: Paisa, from: string, to: string, days: number): Paisa => mulDiv(amount, dayCount(from, to), days);
