import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  allocate, bn, computeSlip, consumption, costPerGoodPiece, earnFromWork, formatTaka, instalmentAllowed, overtimePay, parseDecimal, pickRate,
  shiftDate, slabSplit, splitTeam, taka, rate4, qty, checkPrices, upgradeCharge, unassignedWage, type RateCard, type WorkRow, DEFAULT_LAW,
} from "../src/index.ts";

const card = (over: Partial<RateCard> = {}): RateCard => ({ id: "r1", productId: "p", stepId: "s", size: null, grade: null, from: "2026-01-01", rateE4: rate4("4.20"), slabs: null, slabBasis: "day", ...over });
const row = (date: string, pieces: number, over: Partial<WorkRow> = {}): WorkRow => ({ id: `${date}-${pieces}`, date, productId: "p", stepId: "s", size: null, qtyM: qty(pieces), ...over });
const period = { from: "2026-12-01", to: "2026-12-31", weekStart: 6 };
const total = (rows: WorkRow[], cards: RateCard[], grade: string | null = null) => earnFromWork(rows, cards, grade, period).groups.reduce((s, g) => s + g.amount, 0);

describe("মূল হিসাব", () => {
  it("T01 ১২০ পিস, ৫টি বাতিল, রেট ৳৪.২০ → ৳৪৮৩", () => expect(total([row("2026-12-05", 120 - 5)], [card()])).toBe(taka("483")));
  it("T02 স্ল্যাব: একদিনে ১৩০ → ৳৫৫০", () => {
    const slab = card({ slabs: [{ upToM: qty(100), rateE4: rate4("4") }, { upToM: null, rateE4: rate4("5") }] });
    expect(total([row("2026-12-05", 130)], [slab])).toBe(taka("550"));
  });
  it("T03 দল: ৬০০ × ৳৩, হাজিরা ১, ১, ০.৫", () => {
    expect(splitTeam(taka("1800"), [{ code: "A", weight: 1000 }, { code: "B", weight: 1000 }, { code: "C", weight: 500 }])).toEqual([taka("720"), taka("720"), taka("360")]);
  });
  it("T04 ওভারটাইম ১০ ঘণ্টা → ৳৭৬৯.২৩", () => expect(overtimePay({ basic: taka("8000"), da: 0, minutes: 600, law: DEFAULT_LAW })).toBe(taka("769.23")));
  it("T05 আগের পাওনা ও অগ্রিমের কিস্তি", () => {
    const s = computeSlip({ earnings: [{ kind: "piece", label: "কাজ", amount: taka("6500") }], deductions: [], priorBalance: taka("300"), loans: [{ id: "l", balance: taka("5000"), instalment: taka("1000") }], law: DEFAULT_LAW });
    expect(s.net).toBe(taka("5800"));
    expect(s.loanCuts).toEqual([{ id: "l", amount: taka("1000"), balanceAfter: taka("4000") }]);
  });
  it("T06 মালের ব্যবহার", () => expect(consumption({ pieces: 100, normM: 1500, issuedM: 165000, returnedM: 5000 })).toEqual({ usedM: 160000, normM: 150000, excessM: 10000 }));
  it("T07 ভালো পিসপ্রতি খরচ ৳১৮৭.৫০", () => expect(costPerGoodPiece({ material: taka("12000"), wage: taka("4000"), subcontract: 0, overhead: taka("2000"), good: 96 })).toBe(taka("187.50")));
  it("T09 ১৫ তারিখ থেকে নতুন রেট", () => {
    const cards = [card(), card({ id: "r2", from: "2026-12-15", rateE4: rate4("5") })];
    expect(total([row("2026-12-14", 10)], cards)).toBe(taka("42"));
    expect(total([row("2026-12-15", 10)], cards)).toBe(taka("50"));
  });
});

describe("কঠিন জায়গা", () => {
  it("T13 শেষে একবার round", () => expect(total([row("2026-12-01", 3), row("2026-12-02", 3), row("2026-12-03", 3)], [card({ rateE4: rate4("0.125") })])).toBe(taka("1.13")));
  it("T14 ৳১০০ তিনজনে", () => {
    const w = ["ক", "খ", "গ"].map((code) => ({ code, weight: 1 }));
    expect(splitTeam(taka("100"), w)).toEqual([3334, 3333, 3333]);
  });
  it("T15 দৈনিক স্ল্যাব দুই দিনে আলাদা", () => {
    const slab = card({ slabs: [{ upToM: qty(100), rateE4: rate4("4") }, { upToM: null, rateE4: rate4("5") }] });
    expect(total([row("2026-12-05", 80), row("2026-12-06", 50)], [slab])).toBe(taka("520"));
    expect(total([row("2026-12-05", 80), row("2026-12-06", 50)], [{ ...slab, slabBasis: "period" }])).toBe(taka("550"));
  });
  it("T16 কিস্তির সীমা ১/৩", () => {
    const s = computeSlip({ earnings: [{ kind: "piece", label: "কাজ", amount: taka("2400") }], deductions: [], priorBalance: 0, loans: [{ id: "l", balance: taka("5000"), instalment: taka("1000") }], law: DEFAULT_LAW });
    expect(s.net).toBe(taka("1600"));
    expect(s.loanCuts[0]).toEqual({ id: "l", amount: taka("800"), balanceAfter: taka("4200") });
    expect(instalmentAllowed(taka("2400"), DEFAULT_LAW)).toBe(taka("800"));
  });
  it("T17 হাতে পাওনা কখনো ঋণাত্মক নয়", () => {
    const s = computeSlip({ earnings: [{ kind: "piece", label: "কাজ", amount: taka("500") }, { kind: "correction", label: "আগের ভুল", amount: -taka("800") }], deductions: [], priorBalance: 0, loans: [{ id: "l", balance: 100000, instalment: 10000 }], law: DEFAULT_LAW });
    expect(s.net).toBe(0);
    expect(s.carry).toBe(-taka("300"));
    expect(s.loanCuts).toEqual([]);
  });
  it("T18 (হিসাব) ১০ পিস কম → −৳৪২", () => expect(total([row("2026-12-05", -10)], [card()])).toBe(-taka("42")));
  it("T19 রাতের শিফট শুরুর তারিখে", () => {
    const night = { start: "22:00", end: "06:00" };
    expect(shiftDate("2026-12-15", "05:40", night)).toBe("2026-12-14");
    expect(shiftDate("2026-12-14", "23:10", night)).toBe("2026-12-14");
    expect(shiftDate("2026-12-15", "10:00", { start: "08:00", end: "17:00" })).toBe("2026-12-15");
    const cards = [card(), card({ id: "r2", from: "2026-12-15", rateE4: rate4("5") })];
    expect(total([row(shiftDate("2026-12-15", "05:40", night), 10)], cards)).toBe(taka("42"));
  });
  it("T20 রেট নেই → ৳০ নয়, আলাদা তালিকা", () => {
    const e = earnFromWork([row("2026-12-05", 10)], [], null, period);
    expect(e.groups).toEqual([]);
    expect(e.unpriced.map((r) => r.id)).toEqual(["2026-12-05-10"]);
  });
  it("T21 random: ভাগ, স্লিপ ও লটের মজুরি সবসময় মেলে", () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 10_000_000 }), fc.array(fc.integer({ min: 0, max: 5000 }), { minLength: 1, maxLength: 30 }), (sum, w) => {
      const parts = splitTeam(sum, w.map((weight, i) => ({ code: String(i).padStart(3, "0"), weight })));
      expect(parts.reduce((a, b) => a + b, 0)).toBe(sum);
      expect(parts.every((p) => p >= 0)).toBe(true);
    }));
    fc.assert(fc.property(fc.array(fc.integer({ min: -500_000, max: 2_000_000 }), { maxLength: 12 }), fc.integer({ min: -300_000, max: 300_000 }), fc.integer({ min: 0, max: 900_000 }), fc.integer({ min: 0, max: 200_000 }), (amounts, prior, balance, instalment) => {
      const s = computeSlip({ earnings: amounts.map((amount) => ({ kind: "piece", label: "x", amount })), deductions: [], priorBalance: prior, loans: [{ id: "l", balance, instalment }], law: DEFAULT_LAW });
      const cut = s.loanCuts.reduce((a, c) => a + c.amount, 0);
      expect(s.net).toBeGreaterThanOrEqual(0);
      expect(cut).toBeLessThanOrEqual(balance);
      expect(s.net + s.carry).toBe(prior + amounts.reduce((a, b) => a + b, 0) - cut);
    }));
    fc.assert(fc.property(fc.integer({ min: 0, max: 5_000_000 }), fc.array(fc.integer({ min: 0, max: 600 }), { maxLength: 8 }), fc.integer({ min: 1, max: 4000 }), (wage, minutes, worked) => {
      const r = unassignedWage(wage, minutes.map((m, i) => ({ lotId: String(i), minutes: m })), worked);
      expect(r.lots.reduce((a, l) => a + l.amount, 0) + r.unassigned).toBe(wage);
    }));
  });
});

describe("আরও নিয়ম", () => {
  it("সবচেয়ে নির্দিষ্ট রেট জেতে", () => {
    const cards = [card(), card({ id: "g", grade: "A", rateE4: rate4("4.5") }), card({ id: "z", size: "XL", rateE4: rate4("5") }), card({ id: "zg", size: "XL", grade: "A", rateE4: rate4("6") })];
    const at = (size: string | null, grade: string | null) => pickRate(cards, { productId: "p", stepId: "s", size, grade, date: "2026-12-05" })?.id;
    expect([at(null, null), at("M", "A"), at("XL", "B"), at("XL", "A")]).toEqual(["r1", "g", "z", "zg"]);
  });
  it("স্ল্যাবে বাড়তি রেট শুধু সীমার পরের পিসে", () => expect(slabSplit(qty(130), [{ upToM: qty(100), rateE4: 40000 }, { upToM: null, rateE4: 50000 }])).toEqual([{ qtyM: qty(100), rateE4: 40000 }, { qtyM: qty(30), rateE4: 50000 }]));
  it("বাংলা ও ইংরেজি অঙ্ক", () => {
    expect(taka("১২,৩৪,৫৬৭.৫০")).toBe(123456750);
    expect(parseDecimal("abc", 2)).toBeNull();
    expect(formatTaka(123456750)).toBe("৳১২,৩৪,৫৬৭.৫০");
    expect(formatTaka(-4200)).toBe("−৳৪২.০০");
    expect(bn("2026")).toBe("২০২৬");
  });
  it("বেশি ভগ্নাংশ আগে পয়সা পায়", () => expect(allocate(100, [{ code: "a", weight: 1 }, { code: "b", weight: 2 }])).toEqual([33, 67]));
  it("T34 প্যাকেজ বাড়ানো: ৳১৫০", () => expect(upgradeCharge({ from: taka("500"), to: taka("800"), daysLeft: 15, termDays: 30 })).toBe(taka("150")));
  it("T35 (হিসাব) দুটোর দাম একটির চেয়ে বেশি হতে হবে", () => {
    expect(checkPrices({ mobile: 50000, cloud: 50000, both: 50000 }).ok).toBe(false);
    expect(checkPrices({ mobile: 50000, cloud: 50000, both: 80000 })).toEqual({ ok: true, warn: false });
    expect(checkPrices({ mobile: 50000, cloud: 50000, both: 100000 })).toEqual({ ok: true, warn: true });
  });
});
