import { toLatin } from "./number.ts";
/** 01XXXXXXXXX অথবা null */
export function mobile(input: string): string | null {
  const d = toLatin(input).replace(/[^\d]/g, "").replace(/^(00)?88(?=01)/, "");
  return /^01[3-9]\d{8}$/.test(d) ? d : null;
}
export const maskPhone = (p: string) => p.slice(0, 3) + "•••••" + p.slice(-3);
export function nid(input: string): string | null {
  const d = toLatin(input).replace(/[^\d]/g, "");
  return [10, 13, 17].includes(d.length) ? d : null;
}
export const waNumber = (p: string) => "88" + p;
/** রকেটে ১২ সংখ্যা (শেষে চেক ডিজিট) হতে পারে */
export function mfsNumber(method: string, input: string): string | null {
  const d = toLatin(input).replace(/[^\d]/g, "").replace(/^(00)?88(?=01)/, "");
  if (method === "rocket" && /^01[3-9]\d{9}$/.test(d)) return d;
  return mobile(d);
}
export function contrast(a: string, b: string): number {
  const lum = (h: string) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
