/** তারিখ সবসময় "YYYY-MM-DD" (Asia/Dhaka)। এখানে কোনো ঘড়ি পড়া হয় না। */
const ms = (d: string) => Date.parse(d + "T00:00:00Z");
export const addDays = (d: string, n: number) => new Date(ms(d) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / 86_400_000);
export const dayCount = (from: string, to: string) => daysBetween(from, to) + 1;
/** ০ = রবি … ৫ = শুক্র, ৬ = শনি */
export const weekday = (d: string) => new Date(ms(d)).getUTCDay();
export const weekStartOf = (d: string, weekStart: number) => addDays(d, -((weekday(d) - weekStart + 7) % 7));
export const daysInMonth = (d: string) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate();
export const monthEnd = (d: string) => d.slice(0, 8) + String(daysInMonth(d)).padStart(2, "0");
export const eachDay = (from: string, to: string) => Array.from({ length: Math.max(0, dayCount(from, to)) }, (_, i) => addDays(from, i));
export const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(ms(s)) && addDays(s, 0) === s;

/** মুহূর্তকে (epoch ms) ঢাকার তারিখ ও সময়ে; বাংলাদেশে DST নেই, তাই সবসময় +৬ */
export function dhaka(epochMs: number): { date: string; time: string } {
  const iso = new Date(epochMs + 6 * 3_600_000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}
export const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** রাতের শিফটের ভোরের কাজ আগের দিনের। শিফট শেষের পর ৪ ঘণ্টা পর্যন্ত দেরিতে জমাও আগের দিনের ধরা হয়। */
export function shiftDate(date: string, time: string, shift: { start: string; end: string } | null): string {
  if (!shift || minutes(shift.end) > minutes(shift.start)) return date;
  return minutes(time) < Math.min(minutes(shift.end) + 240, minutes(shift.start)) ? addDays(date, -1) : date;
}
export function ageOn(birth: string, on: string): number {
  return Number(on.slice(0, 4)) - Number(birth.slice(0, 4)) - (on.slice(5) < birth.slice(5) ? 1 : 0);
}
export function addMonths(d: string, n: number): string {
  const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)) - 1 + n;
  const first = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  return first.slice(0, 8) + String(Math.min(Number(d.slice(8)), daysInMonth(first))).padStart(2, "0");
}
/** কর্মদিবস গুনে শেষ তারিখ (সাপ্তাহিক ও উৎসব ছুটি বাদ) */
export function addWorkingDays(from: string, n: number, off: { weekly: number[]; holidays: ReadonlySet<string> }): string {
  let d = from;
  for (let guard = 0; n > 0 && guard < 400; guard++) {
    d = addDays(d, 1);
    if (!off.weekly.includes(weekday(d)) && !off.holidays.has(d)) n--;
  }
  return d;
}
export const workingDays = (from: string, to: string, off: { weekly: number[]; holidays: ReadonlySet<string> }) =>
  eachDay(from, to).filter((d) => !off.weekly.includes(weekday(d)) && !off.holidays.has(d)).length;
