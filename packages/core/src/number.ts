/** টাকা সবসময় পূর্ণ সংখ্যার পয়সায়; রেট টাকার ১০,০০০ ভাগে (E4); পরিমাণ ১,০০০ ভাগে (M)। কোথাও float হিসাব নেই। */
export type Paisa = number;
export type RateE4 = number;
export type QtyM = number;

const BN = "০১২৩৪৫৬৭৮৯";
export const toLatin = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
export const bn = (s: string | number) => String(s).replace(/[0-9]/g, (d) => BN[Number(d)]!);

/** "১২,৩৪৫.৫০" বা "12345.5" → scaled integer; ভুল লেখা বা বেশি দশমিক হলে null */
export function parseDecimal(input: string | number, scale: number): number | null {
  const s = toLatin(String(input)).replace(/[,\s৳]/g, "").replace(/[−–]/g, "-");
  const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (!m[2] && !m[3])) return null;
  const frac = m[3] ?? "";
  if (frac.length > scale && /[1-9]/.test(frac.slice(scale))) return null;
  const n = Number((m[2] || "0") + frac.slice(0, scale).padEnd(scale, "0"));
  return Number.isSafeInteger(n) ? (m[1] && n ? -n : n) : null;
}
const must = (scale: number) => (v: string | number): number => {
  const n = parseDecimal(v, scale);
  if (n === null) throw new Error(`সংখ্যা ঠিক নেই: ${v}`);
  return n;
};
export const taka = must(2);
export const rate4 = must(4);
export const qty = must(3);

/** half-up, শূন্য থেকে দূরে (−৪২.৫ → −৪৩), যাতে যোগ ও বিয়োগ একই অঙ্কে মেলে */
export function divRound(n: bigint, d: bigint): number {
  if (d < 0n) { n = -n; d = -d; }
  const neg = n < 0n;
  const q = ((neg ? -n : n) * 2n + d) / (2n * d);
  return Number(neg ? -q : q);
}
export const mulDiv = (a: number, b: number, d: number): number => divRound(BigInt(a) * BigInt(b), BigInt(d));
/** পিস × রেট → পয়সা। qtyM(১০^৩) × E4(১০^৪) = ১০^৭ ভাগের টাকা = ১০^৫ ভাগের পয়সা */
export const amountOf = (qtyM: QtyM, rateE4: RateE4): Paisa => mulDiv(qtyM, rateE4, 100_000);

function group(int: string): string {
  if (int.length <= 3) return int;
  return int.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ",") + "," + int.slice(-3);
}
export function formatScaled(n: number, scale: number, opt: { min?: number; latin?: boolean } = {}): string {
  const abs = String(Math.abs(n)).padStart(scale + 1, "0");
  const int = group(scale ? abs.slice(0, -scale) : abs);
  let frac = scale ? abs.slice(-scale) : "";
  while (frac.length > (opt.min ?? 0) && frac.endsWith("0")) frac = frac.slice(0, -1);
  const s = (n < 0 ? "−" : "") + int + (frac ? "." + frac : "");
  return opt.latin ? s : bn(s);
}
export const formatTaka = (p: Paisa, latin = false) => {
  const s = formatScaled(p, 2, { min: 2, latin });
  return s.startsWith("−") ? "−৳" + s.slice(1) : "৳" + s;
};
export const formatRate = (r: RateE4, latin = false) => "৳" + formatScaled(r, 4, { min: 2, latin });
export const formatQty = (q: QtyM, latin = false) => formatScaled(q, 3, { latin });

/** বড় ভগ্নাংশ আগে, সমান হলে কোডের ক্রমে। যোগফল সবসময় total। */
export function allocate(total: number, parts: { code: string; weight: number }[]): number[] {
  if (!parts.length) return [];
  const neg = total < 0;
  const t = BigInt(Math.abs(total));
  let w = parts.map((p) => BigInt(p.weight));
  let sum = w.reduce((a, b) => a + b, 0n);
  if (sum === 0n) { w = parts.map(() => 1n); sum = BigInt(parts.length); }
  const out = w.map((x) => ({ q: (t * x) / sum, r: (t * x) % sum }));
  let left = Number(t - out.reduce((a, o) => a + o.q, 0n));
  const order = parts.map((_, i) => i).sort((a, b) => {
    const d = out[b]!.r - out[a]!.r;
    return d > 0n ? 1 : d < 0n ? -1 : parts[a]!.code < parts[b]!.code ? -1 : parts[a]!.code > parts[b]!.code ? 1 : a - b;
  });
  for (const i of order) { if (!left) break; out[i]!.q += 1n; left--; }
  return out.map((o) => (neg ? -Number(o.q) : Number(o.q)));
}
