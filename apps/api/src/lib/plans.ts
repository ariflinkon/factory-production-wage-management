import { checkPrices, upgradeCharge, type PackageKind } from "@k/core";
import { db } from "./db.ts";
import { bad, Fail } from "./http.ts";
export interface Cell { package: PackageKind; workersUpTo: number; termMonths: number; price: number }
export const activePrices = async () => (await db.platform.priceRow.findMany({ where: { active: true }, orderBy: [{ workersUpTo: "asc" }, { termMonths: "asc" }] })).map((r) => ({ id: r.id, package: r.package as PackageKind, workersUpTo: r.workersUpTo, termMonths: r.termMonths, price: Number(r.price), version: r.version }));
/** ছকের প্রতি ঘরে তিন দাম একসাথে দেখা হয়; পুরোনো সারি থাকে, তাই চলতি মেয়াদের দাম বদলায় না */
export async function savePrices(rows: Cell[], by: string, confirm: boolean) {
  const g = Map.groupBy(rows, (r) => `${r.workersUpTo}|${r.termMonths}`), warn: string[] = [];
  if (!rows.length) throw bad("অন্তত একটি ধাপের দাম দিন।", "Enter at least one row.");
  for (const [k, c] of g) {
    const p = (x: PackageKind) => c.filter((r) => r.package === x);
    if (c.length !== 3 || (["mobile", "cloud", "both"] as const).some((x) => p(x).length !== 1)) throw bad("প্রতি ধাপ ও মেয়াদে তিনটি প্যাকেজেরই দাম দিন।", "Give all three prices for each row.", "PRICE_MISSING", { cell: k });
    const r = checkPrices({ mobile: p("mobile")[0]!.price, cloud: p("cloud")[0]!.price, both: p("both")[0]!.price });
    if (!r.ok) throw bad(`"মোবাইল + ক্লাউড"-এর দাম আলাদা যেকোনো একটির চেয়ে বেশি হতে হবে (${k.replace("|", " জন, ")} মাস)।`, "The price of both must be higher than either one.", "PRICE_BOTH", { cell: k });
    if (r.warn) warn.push(k);
  }
  if (warn.length && !confirm) throw new Fail(409, "CONFIRM", "কিছু ঘরে একসাথে কেনার দাম আলাদা দুটোর যোগফলের সমান বা বেশি। তাহলে একসাথে কেনার লাভ থাকে না।", "Buying both together saves nothing in some rows.", { confirm: warn });
  const v = ((await db.platform.priceRow.aggregate({ _max: { version: true } }))._max.version ?? 0) + 1;
  await db.platform.$transaction([db.platform.priceRow.updateMany({ where: { active: true }, data: { active: false } }), db.platform.priceRow.createMany({ data: rows.map((r) => ({ ...r, version: v })) }), db.platform.platformAudit.create({ data: { by, action: "prices", detail: { version: v, rows: rows.length } } })]);
  return { version: v, warn };
}
export async function couponCut(code: string | undefined, price: number, today: string) {
  if (!code) return { cut: 0, code: null };
  const c = await db.platform.coupon.findUnique({ where: { code: code.trim().toUpperCase() } });
  if (!c || !c.active || (c.validTo && c.validTo < today) || (c.maxUses !== null && c.used >= c.maxUses)) throw bad("কুপনটি চলে না বা মেয়াদ শেষ।", "This coupon is not valid.", "COUPON");
  return { cut: Math.min(price, Number(c.amount) || Math.round((price * c.percent) / 100)), code: c.code };
}
/** কেনার আগে অঙ্ক: বাড়ালে বাকি দিনের পার্থক্য, কমালে পরের নবায়ন থেকে */
export async function quote(factoryId: string, want: { package: PackageKind; workersUpTo: number; termMonths: number; coupon?: string }, today: string) {
  const sub = await db.platform.subscription.findUniqueOrThrow({ where: { factoryId } }), rows = await activePrices();
  const cell = rows.find((r) => r.package === want.package && r.workersUpTo === want.workersUpTo && r.termMonths === want.termMonths);
  if (!cell) throw bad("এই প্যাকেজের দাম বসানো নেই।", "This package has no price yet.", "NO_PRICE");
  const now = Date.now(), termDays = Math.round((sub.endsAt.getTime() - sub.startsAt.getTime()) / 86_400_000), daysLeft = Math.max(0, Math.ceil((sub.endsAt.getTime() - now) / 86_400_000));
  const running = !sub.trial && daysLeft > 0, bigger = (want.package === "both" && sub.package !== "both") || (sub.workerLimit !== null && want.workersUpTo > sub.workerLimit), side = running && want.package !== sub.package && want.package !== "both" && sub.package !== "both";
  // চলতি মেয়াদের দাম কেনার সময়কারটিই (priceId/price), এখনকার ছকের নয়
  const from = Number(sub.price) || rows.find((r) => r.package === sub.package && r.workersUpTo === sub.workerLimit && r.termMonths === sub.termMonths)?.price || 0;
  const same = rows.find((r) => r.package === want.package && r.workersUpTo === want.workersUpTo && r.termMonths === sub.termMonths)?.price ?? cell.price;
  if (running && bigger) { const pay = upgradeCharge({ from, to: same, daysLeft, termDays }); return { kind: "upgrade" as const, pay, now: true, daysLeft, termDays, from, to: same }; }
  const c = await couponCut(want.coupon, cell.price, today);
  if (running && (side || want.package !== sub.package || (sub.workerLimit !== null && want.workersUpTo < sub.workerLimit))) return { kind: "later" as const, pay: cell.price - c.cut, now: false, startsAt: sub.endsAt, price: cell.price, cut: c.cut };
  return { kind: "buy" as const, pay: cell.price - c.cut, now: true, price: cell.price, cut: c.cut };
}
