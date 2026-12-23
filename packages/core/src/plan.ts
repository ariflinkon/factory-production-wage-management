import { mulDiv, type Paisa } from "./number.ts";
export type PackageKind = "mobile" | "cloud" | "both";
export type ClientKind = "web" | "app";
export const PACKAGES: PackageKind[] = ["mobile", "cloud", "both"];
export const packageAllows = (p: PackageKind, c: ClientKind) => p === "both" || (p === "mobile" ? c === "app" : c === "web");
export function checkPrices(p: { mobile: Paisa; cloud: Paisa; both: Paisa }): { ok: boolean; warn: boolean } {
  const ok = p.mobile > 0 && p.cloud > 0 && p.both > Math.max(p.mobile, p.cloud);
  return { ok, warn: ok && p.both >= p.mobile + p.cloud };
}
/** বাকি দিনের জন্য শুধু দামের পার্থক্য */
export const upgradeCharge = (i: { from: Paisa; to: Paisa; daysLeft: number; termDays: number }): Paisa =>
  i.termDays <= 0 ? 0 : Math.max(0, mulDiv(i.to - i.from, Math.min(Math.max(0, i.daysLeft), i.termDays), i.termDays));
/** active → grace (৭ দিন) → readonly। readonly-তে দেখা ও export চলে, লেখা নয়। */
export function subscriptionState(endsAt: number, now: number, graceDays = 7): "active" | "grace" | "readonly" {
  return now <= endsAt ? "active" : now <= endsAt + graceDays * 86_400_000 ? "grace" : "readonly";
}
