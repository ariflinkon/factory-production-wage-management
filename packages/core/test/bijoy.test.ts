import { expect, it } from "vitest";
import { bijoyToUnicode, looksBijoy, mobile, nid, contrast, can, scopeOf, canMove, shiftDate, resignBenefit, DEFAULT_LAW, addWorkingDays, overlapsNight, notesNeeded, subscriptionState, packageAllows, issueValue, quotePrice, escposRaster } from "../src/index.ts";

it("T30 (লেখা) বিজয় → Unicode", () => {
  const cases: [string, string][] = [["Avgvi", "আমার"], ["iwng", "রহিম"], ["DwÏb", "উদ্দিন"], ["ÿz`ª", "ক্ষুদ্র"], ["¯¿x", "স্ত্রী"], ["Drcv`b", "উৎপাদন"], ["AwMÖg", "অগ্রিম"], ["Kg©", "কর্ম"], ["Kg©Pvix", "কর্মচারী"], ["†gvt Kwig", "মোঃ করিম"], ["†eMg", "বেগম"], ["mvjgv 123", "সালমা ১২৩"], ["i¨vK", "র‍্যাক"], ["wcÖ›U", "প্রিন্ট"], ["mv‡KjvB", "সাকেলাই"], ["†hŠ_", "যৌথ"]];
  for (const [a, b] of cases) expect(bijoyToUnicode(a), a).toBe(b.normalize("NFC"));
  expect(looksBijoy("†gvt Kwig")).toBe(true);
  expect(looksBijoy("Karim")).toBe(false);
  expect(looksBijoy("করিম")).toBe(false);
});
it("ফোন, NID ও contrast", () => {
  expect(mobile("+৮৮০১৭১২-৩৪৫৬৭৮")).toBe("01712345678");
  expect(mobile("0171234567")).toBeNull();
  expect(nid("1234567890")).toBe("1234567890");
  expect(contrast("#C2480A", "#FFFFFF")).toBeGreaterThan(4.5);
  expect(contrast("#C2480A", "#263340")).toBeLessThan(3);
});
it("অনুমতির ছক", () => {
  expect(can("supervisor", "profit.read")).toBe(false);
  expect(can("supervisor", "rate.read")).toBe(false);
  expect(can("supervisor", "wage.read")).toBe(false);
  expect(scopeOf("supervisor", "work.write")).toBe("team");
  expect(can("manager", "profit.read")).toBe(false);
  expect(can("manager", "profit.read", { "manager.profit": true })).toBe(true);
  expect(can("storekeeper", "stock.price")).toBe(false);
  expect(can("accountant", "private.read")).toBe(false);
  expect(can("accountant", "paynumber.read")).toBe(true);
});
it("অবস্থার প্রবাহ", () => {
  expect(canMove("wage", "draft", "approved")).toBe(false);
  expect(canMove("wage", "checked", "draft")).toBe(true);
  expect(canMove("work", "locked", "approved")).toBe(false);
  expect(canMove("order", "done", "cancelled")).toBe(false);
});
it("আইনের হিসাব", () => {
  const r = (joined: string, left: string) => resignBenefit({ joined, left, dailyWage: 10000, law: DEFAULT_LAW });
  expect(r("2024-01-01", "2026-06-01")).toEqual({ years: 2, days: 14, amount: 140000 });
  expect(r("2021-01-01", "2026-06-01").days).toBe(75);
  expect(r("2016-01-01", "2026-06-01").days).toBe(300);
  expect(r("2026-01-01", "2026-06-01").amount).toBe(0);
  expect(addWorkingDays("2026-12-31", 7, { weekly: [5], holidays: new Set() })).toBe("2027-01-09");
  expect(overlapsNight("20:00", "23:00", DEFAULT_LAW)).toBe(true);
  expect(overlapsNight("08:00", "17:00", DEFAULT_LAW)).toBe(false);
  expect(overlapsNight("05:00", "13:00", DEFAULT_LAW)).toBe(true);
  expect(shiftDate("2026-12-15", "07:30", { start: "22:00", end: "06:00" })).toBe("2026-12-14");
});
it("নোট, মেয়াদ, গড় দাম ও প্রিন্ট", () => {
  expect(notesNeeded([258000, 75000])).toEqual([{ note: 1000, count: 2 }, { note: 500, count: 2 }, { note: 200, count: 1 }, { note: 50, count: 2 }, { note: 20, count: 1 }, { note: 10, count: 1 }]);
  const day = 86_400_000;
  expect([subscriptionState(10 * day, 9 * day), subscriptionState(10 * day, 12 * day), subscriptionState(10 * day, 18 * day)]).toEqual(["active", "grace", "readonly"]);
  expect([packageAllows("mobile", "web"), packageAllows("cloud", "app"), packageAllows("both", "app")]).toEqual([false, false, true]);
  expect(issueValue({ qtyM: 3000, value: 10000 }, 1000)).toBe(3333);
  expect(issueValue({ qtyM: 3000, value: 10000 }, 3000)).toBe(10000);
  expect(quotePrice(10000, 20, "cost")).toEqual({ price: 12000, profit: 2000 });
  expect(quotePrice(10000, 20, "price")).toEqual({ price: 12500, profit: 2500 });
  const px = new Uint8Array(8 * 4).fill(255); px[0] = px[1] = px[2] = 0;
  expect([...escposRaster(px, 8, 1, { cut: false })].slice(0, 11)).toEqual([27, 64, 29, 118, 48, 0, 1, 0, 1, 0, 0x80]);
});
