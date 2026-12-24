import { randomUUID as uuid } from "node:crypto";
import { addDays, addMonths, bomNeed, daysBetween, qty, rate4, taka, weekday } from "@k/core";
import { db } from "./lib/db.ts";
/** ডেমোর উৎপাদন: অর্ডার → লট → মাল → ধাপে ধাপে কাজ → গুদাম। সব আসল API দিয়ে, তাই সব নিয়ম মানে। */
export interface Kit { units?: string[]; id: string; kind: string; today: string; first: string; api<T = any>(method: string, path: string, body?: unknown): Promise<T>; rnd(a: number, b: number): number; products: any[]; step(name: string): string }
interface Mat { name: string; unit: string; price: string; low: number; roll?: [string, number] }
interface Spec { buyers: string[]; suppliers: string[]; contractor: string; outStep: string; mats: Mat[]; bom: Record<string, [string, string, number][]>; prices: Record<string, string>; outRate: string; lot: number; orders: { product: number; qty: number; buyer: number; day: number; due: number; color: string; status?: "quotation" }[]; machines: [string, string][] }
const SPECS: Record<string, Spec> = {
  sewing: {
    buyers: ["আল-মদিনা গার্মেন্টস", "নিউ মার্কেট হোলসেল", "রূপসী বুটিক", "বিসমিল্লাহ ফ্যাশন"], suppliers: ["ইসলামপুর ক্লথ স্টোর", "সততা এক্সেসরিজ"], contractor: "জালাল বোতাম হাউস", outStep: "বোতাম ও ঘর", outRate: "4.50", lot: 200,
    mats: [{ name: "নিট কাপড়", unit: "কেজি", price: "420", low: 45, roll: ["রোল", 22] }, { name: "সেলাই সুতা", unit: "কোন", price: "85", low: 12 }, { name: "বোতাম", unit: "পিস", price: "0.60", low: 1000, roll: ["গ্রোস", 144] }, { name: "লেবেল", unit: "পিস", price: "1.20", low: 300 }, { name: "পলি ব্যাগ", unit: "পিস", price: "1.50", low: 150 }],
    bom: { "পোলো শার্ট": [["নিট কাপড়", "28", 100], ["সেলাই সুতা", "3", 100], ["বোতাম", "3", 1], ["লেবেল", "1", 1], ["পলি ব্যাগ", "1", 1]], "টি-শার্ট": [["নিট কাপড়", "18", 100], ["সেলাই সুতা", "2", 100], ["লেবেল", "1", 1], ["পলি ব্যাগ", "1", 1]] }, prices: { "পোলো শার্ট": "265", "টি-শার্ট": "165" },
    orders: [{ product: 1, qty: 1600, buyer: 0, day: 0, due: 12, color: "নেভি" }, { product: 0, qty: 1000, buyer: 1, day: 0, due: 16, color: "সাদা" }, { product: 1, qty: 2000, buyer: 2, day: 6, due: 21, color: "মেরুন" }, { product: 0, qty: 1200, buyer: 3, day: 9, due: 27, color: "কালো" }, { product: 1, qty: 2400, buyer: 0, day: 16, due: 32, color: "বটল গ্রিন" }, { product: 0, qty: 1600, buyer: 1, day: 22, due: 44, color: "আকাশি" }, { product: 1, qty: 2400, buyer: 3, day: 26, due: 46, color: "ছাই" }, { product: 0, qty: 800, buyer: 2, day: 30, due: 52, color: "সাদা", status: "quotation" }],
    machines: [["জুকি প্লেইন", "S-01"], ["জুকি প্লেইন", "S-02"], ["ওভারলক ৪ সুতা", "O-01"], ["কাটিং মেশিন ৮ ইঞ্চি", "C-01"], ["স্টিম আয়রন", "I-01"]],
  },
  shoe: {
    buyers: ["স্টেপ আপ সুজ", "মদিনা সু স্টোর", "ঢাকা ফুটওয়্যার", "শাপলা সু প্যালেস"], suppliers: ["বংশাল রেক্সিন হাউস", "মা সোল ট্রেডার্স"], contractor: "করিম সোল সেন্টার", outStep: "সোল লাগানো", outRate: "17", lot: 100,
    mats: [{ name: "রেক্সিন", unit: "গজ", price: "260", low: 40, roll: ["রোল", 30] }, { name: "রাবার সোল", unit: "জোড়া", price: "95", low: 150 }, { name: "আঠা", unit: "কেজি", price: "310", low: 10, roll: ["ড্রাম", 15] }, { name: "আস্তর কাপড়", unit: "গজ", price: "110", low: 30 }, { name: "জুতার বক্স", unit: "পিস", price: "14", low: 200 }],
    bom: { "পুরুষের স্যান্ডেল": [["রেক্সিন", "22", 100], ["রাবার সোল", "1", 1], ["আঠা", "4.5", 100], ["আস্তর কাপড়", "12", 100], ["জুতার বক্স", "1", 1]], "লেডিস জুতা": [["রেক্সিন", "26", 100], ["রাবার সোল", "1", 1], ["আঠা", "5", 100], ["আস্তর কাপড়", "16", 100], ["জুতার বক্স", "1", 1]] }, prices: { "পুরুষের স্যান্ডেল": "390", "লেডিস জুতা": "435" },
    orders: [{ product: 0, qty: 500, buyer: 0, day: 0, due: 13, color: "কালো" }, { product: 1, qty: 400, buyer: 1, day: 0, due: 17, color: "গোল্ডেন" }, { product: 0, qty: 600, buyer: 2, day: 7, due: 22, color: "চকলেট" }, { product: 1, qty: 500, buyer: 3, day: 11, due: 28, color: "মেরুন" }, { product: 0, qty: 800, buyer: 1, day: 17, due: 32, color: "কালো" }, { product: 1, qty: 600, buyer: 0, day: 23, due: 45, color: "সিলভার" }, { product: 0, qty: 700, buyer: 2, day: 27, due: 50, color: "ট্যান" }, { product: 1, qty: 300, buyer: 3, day: 30, due: 55, color: "কালো", status: "quotation" }],
    machines: [["আপার সেলাই মেশিন", "U-01"], ["আপার সেলাই মেশিন", "U-02"], ["লাস্টিং মেশিন", "L-01"], ["সোল প্রেস", "P-01"], ["গ্রাইন্ডিং মেশিন", "G-01"]],
  },
};
interface Lot { id: string; code: string; productId: string; product: string; size: string | null; qty: number; orderId: string; steps: string[]; good: Record<string, number>; used: Record<string, number>; start: string; out?: { id: string; qty: number; back: string }; tried?: boolean; done?: boolean }
export class Maker {
  s: Spec; lots: Lot[] = []; orders: { id: string; spec: Spec["orders"][number]; lines: { size: string | null; left: number }[]; total: number }[] = []; parties = new Map<string, string>(); mats = new Map<string, Mat & { id: string; have: number }>(); wh = ""; madeLots = 0; polo = 0; bank = ""; cash = ""; bills = 0;
  later: { date: string; run: () => Promise<unknown> }[] = []; ready = new Map<string, { productId: string; size: string | null; color: string; qty: number }[]>(); sent = new Map<string, number>();
  constructor(public k: Kit) { this.s = SPECS[k.kind]!; }
  private price = (m: Mat, date: string) => { const w = Math.floor(daysBetween(this.k.first, date) / 9), p = taka(m.price); return p + Math.round((p * [0, 3, -2, 4, 2][w % 5]!) / 100); };
  private async buy(name: string, need: number, date: string) {
    const m = this.mats.get(name)!, size = m.roll?.[1] ?? 10, q = Math.ceil(need / size) * size, total = Math.round(this.price(m, date) * q), partyId = this.parties.get(this.s.suppliers[["নিট কাপড়", "রেক্সিন", "আস্তর কাপড়"].includes(name) ? 0 : 1]!)!;
    await this.k.api("POST", "/api/stock/purchase", { id: uuid(), partyId, warehouseId: this.wh, date, confirm: true, lines: [{ materialId: m.id, qtyM: qty(q), value: total }], paid: 0 }); m.have += q;
    this.at(addDays(date, 6), (d) => this.money(partyId, "out", Math.round((total * 0.8) / 100_000) * 100_000, d));
  }
  private at(date: string, run: (date: string) => Promise<unknown>) { this.later.push({ date, run: () => run(date) }); }
  private money(partyId: string, dir: "in" | "out", amount: number, date: string) { return amount > 0 ? this.k.api("POST", `/api/parties/${partyId}/money`, { dir, amount, date, accountId: this.bank }) : Promise.resolve(); }
  private spend(date: string, category: string, tk: number, note: string | null = null, bank = false) { return this.k.api("POST", "/api/expenses", { date, category, amount: taka(tk), accountId: bank ? this.bank : this.cash, note }); }
  /** মাল পাঠানো, বিল, আর ক্রেতার টাকা কিছুদিন পর; কেউ চেকে দেন, কেউ দেরি করেন */
  private async ship(o: Maker["orders"][number], d: string, last: boolean) {
    const lines = this.ready.get(o.id)!, partyId = this.parties.get(this.s.buyers[o.spec.buyer]!)!, price = Math.round(o.total / o.spec.qty), total = lines.reduce((a, l) => a + l.qty, 0) * price, n = ++this.bills, slow = o.spec.buyer === 3;
    await this.k.api("POST", "/api/deliveries", { id: uuid(), partyId, orderId: o.id, date: d, dueDate: addDays(d, slow ? 5 : 15), vehicle: n % 2 ? "পিকআপ, ঢাকা মেট্রো" : "ভ্যান", bill: true, confirm: true, lines: lines.map((l) => ({ productId: l.productId, size: l.size, color: l.color, qtyM: qty(l.qty), price })) });
    this.sent.set(o.id, (this.sent.get(o.id) ?? 0) + lines.reduce((a, l) => a + l.qty, 0)); this.ready.set(o.id, []);
    await this.spend(d, "transport", 600 + (n % 4) * 150);
    if (last) await this.k.api("POST", `/api/orders/${o.id}/move`, { to: "done" });
    const pay = Math.round((total * (slow ? 0.3 : 0.75)) / 100_000) * 100_000;
    if (n % 3 === 0) { const date = addDays(d, 8), c = await this.k.api("POST", "/api/cheques", { direction: "in", partyId, no: String(4_100_200 + n * 37), bank: "ইসলামী ব্যাংক", date, amount: pay }); this.at(addDays(date, 1), (x) => this.k.api("POST", `/api/cheques/${c.id}/move`, { to: "cleared", date: x, accountId: this.bank })); }
    else this.at(addDays(d, 4 + (n % 5)), (x) => this.money(partyId, "in", pay, x));
  }
  private async books(d: string) {
    const n = daysBetween(this.k.first, d), dd = Number(d.slice(8)), shoe = this.k.kind === "shoe";
    for (const j of this.later.filter((x) => x.date <= d)) await j.run(); this.later = this.later.filter((x) => x.date > d);
    if (n === 1 || dd === 5 || (dd === 6 && weekday(d) === 6)) await this.spend(d, "rent", shoe ? 28_000 : 35_000, "কারখানার ভাড়া", true);
    if (n === 3 || dd === 11 || (dd === 12 && weekday(d) === 6)) await this.spend(d, "electricity", shoe ? 11_460 : 16_830, "বিদ্যুৎ বিল", true);
    if (weekday(d) === 4) await this.spend(d, "tea", 1200 + this.k.rnd(0, 6) * 50);
    if (weekday(d) === 6 && n) await this.k.api("POST", "/api/cash/transfer", { from: this.bank, to: this.cash, amount: taka(shoe ? 58_000 : 48_000), charge: 0, date: d, note: "মজুরির জন্য তোলা" });
    if (n === 20) await this.k.api("POST", "/api/cash/owner", { dir: "out", amount: taka(20_000), accountId: this.bank, date: d, note: "সংসার খরচ" });
  }
  async setup() {
    const { k, s } = this; const day = k.first; this.cash = (await k.api("GET", "/api/accounts"))[0].id; await k.api("POST", `/api/accounts/${this.cash}/opening`, { amount: taka(85_000), date: day });
    this.bank = (await k.api("POST", "/api/accounts", { name: "ইসলামী ব্যাংক", kind: "bank", opening: taka(k.kind === "shoe" ? 420_000 : 460_000), date: day })).id; this.wh = (await k.api("GET", "/api/warehouses"))[0].id;
    for (const [kind, list] of [["buyer", s.buyers], ["supplier", s.suppliers], ["contractor", [s.contractor]]] as const) for (const name of list) this.parties.set(name, (await k.api("POST", "/api/parties", { kind, name, ...(kind === "buyer" ? { creditLimit: taka(600_000) } : {}) })).id);
    for (const m of s.mats) this.mats.set(m.name, { ...m, have: 0, id: (await k.api("POST", "/api/materials", { name: m.name, unit: m.unit, lowM: qty(m.low), conversions: m.roll ? [{ unit: m.roll[0], perM: qty(m.roll[1]) }] : [] })).id });
    for (const [p, lines] of Object.entries(s.bom)) await k.api("POST", "/api/bom", { productId: k.products.find((x) => x.name === p).id, wasteBp: 300, lines: lines.map(([m, q, per]) => ({ materialId: this.mats.get(m)!.id, qtyM: qty(q), per })) });
    for (const [i, [name, code]] of s.machines.entries()) await k.api("POST", "/api/machines", { name, code, serviceEveryDays: 45, lastService: addDays(k.today, -[50, 20, 41, 12, 30][i]!) });
  }
  /** সেদিনের নতুন অর্ডার, বাইরে থেকে ফেরত, আর কাটিংয়ে কাজ কমলে নতুন লট */
  async morning(d: string) {
    const { k, s } = this, n = daysBetween(k.first, d);
    for (const o of s.orders) if (!this.orders.some((x) => x.spec === o) && o.day <= n) {
      const p = k.products[o.product], sizes: (string | null)[] = p.sizes.length ? p.sizes : [null], price = taka(s.prices[p.name]!), lines = sizes.map((size) => ({ size, left: 0 }));
      for (let left = o.qty, i = 0; left > 0; left -= s.lot, i++) lines[[1, 2, 0, 3, 1, 2, 4, 3][i % 8]! % lines.length]!.left += Math.min(left, s.lot);
      const total = o.qty * price, r = await k.api("POST", "/api/orders", { partyId: this.parties.get(s.buyers[o.buyer]!), date: d, dueDate: addDays(k.first, o.due), status: o.status ?? "confirmed", lines: lines.filter((l) => l.left).map((l) => ({ productId: p.id, size: l.size, color: o.color, qtyM: qty(l.left), price })), advance: o.status ? 0 : Math.round(total / 5 / 100_000) * 100_000 });
      await k.api("POST", `/api/orders/${r.id}/sample`, { status: o.status ? "making" : "approved" }); this.orders.push({ id: r.id, spec: o, lines: lines.filter((l) => l.left), total });
    }
    for (const l of this.lots) if (l.out && l.out.back <= d) { const short = l.out.qty > 60 ? k.rnd(0, 2) : 0, good = l.out.qty - short; await k.api("POST", `/api/sub/${l.out.id}/return`, { date: d, goodM: qty(good), rejectM: qty(short) }); l.good[k.step(s.outStep)] = (l.good[k.step(s.outStep)] ?? 0) + good; l.out = undefined; }
    let uncut = this.lots.filter((l) => !l.done).reduce((a, l) => a + l.qty - (l.used[l.steps[0]!] ?? 0), 0);
    while (uncut < s.lot * (k.kind === "sewing" ? 3 : 2.5)) {
      const live = this.orders.filter((o) => !o.spec.status && o.lines.some((x) => x.left > 0)); if (!live.length) break;
      const o = live[this.madeLots % 3 === 2 && live[1] ? 1 : 0]!, line = o.lines.find((x) => x.left > 0)!, p = k.products[o.spec.product], q = Math.min(line.left, s.lot); line.left -= q;
      const r = await k.api("POST", "/api/lots", { productId: p.id, orderId: o.id, size: line.size, color: o.spec.color, qtyM: qty(q), dueDate: addDays(k.first, o.spec.due), unitId: k.units?.[k.products.indexOf(p) % 2] });
      this.lots.push({ id: r.id, code: r.code, productId: p.id, product: p.name, size: line.size, qty: q, orderId: o.id, steps: p.steps.map((x: any) => x.stepId ?? x.id ?? x), good: {}, used: {}, start: d }); this.madeLots++; uncut += q;
      const over = this.madeLots % 9 === 4 ? 1.08 : 1 + k.rnd(-5, 25) / 1000, lines = [];
      for (const [name, per, by] of s.bom[p.name]!) { const need = Number((bomNeed({ qtyM: qty(per), per: by }, qty(q)) / 1000 * (by === 1 ? 1 : over)).toFixed(by === 1 ? 0 : 1)), m = this.mats.get(name)!; if (m.have < need) await this.buy(name, need * 5, d); m.have -= need; lines.push({ materialId: m.id, qtyM: qty(need.toFixed(3)) }); }
      await k.api("POST", "/api/stock/issue", { id: uuid(), date: d, warehouseId: this.wh, lotId: r.id, lines, confirm: true });
    }
  }
  /** এই ধাপে কাজ বাকি এমন প্রথম লট */
  pick(stepId: string) {
    for (const l of this.lots) { const i = l.steps.indexOf(stepId); if (i < 0 || l.done || l.out) continue; const room = (i ? (l.good[l.steps[i - 1]!] ?? 0) : l.qty) - (l.used[stepId] ?? 0); if (room > 0) return { lot: l, room }; }
    return null;
  }
  did(l: Lot, stepId: string, good: number, bad: number) { l.good[stepId] = (l.good[stepId] ?? 0) + good; l.used[stepId] = (l.used[stepId] ?? 0) + good + bad; }
  async evening(d: string) {
    const { k, s } = this, out = k.step(s.outStep);
    for (const l of this.lots) {
      if (l.done) continue; const i = l.steps.indexOf(out);
      if (i > 0 && !l.out && !l.tried && (l.good[l.steps[i - 1]!] ?? 0) - (l.used[out] ?? 0) >= s.lot * 0.8) { l.tried = true; if (this.polo++ % 3 === 1) { const q = l.good[l.steps[i - 1]!]! - (l.used[out] ?? 0), id = uuid(); await k.api("POST", "/api/sub", { id, partyId: this.parties.get(s.contractor), lotId: l.id, stepId: out, qtyM: qty(q), rateE4: rate4(s.outRate), date: d, dueDate: addDays(d, 3) }); l.used[out] = (l.used[out] ?? 0) + q; l.out = { id, qty: q, back: addDays(d, 3) }; } }
      const full = l.steps.every((x, j) => (l.used[x] ?? 0) >= (j ? (l.good[l.steps[j - 1]!] ?? 0) : l.qty));
      if (full && !l.out) { const good = l.good[l.steps.at(-1)!] ?? 0; await k.api("POST", `/api/lots/${l.id}/receive`, { qtyM: qty(good), date: d }); await k.api("POST", `/api/lots/${l.id}/move`, { to: "done", confirm: true }); l.done = true; await db.tenant(k.id, (tx) => tx.lot.update({ where: { id: l.id }, data: { doneDate: d } })); const o = this.orders.find((x) => x.id === l.orderId)!, r = this.ready.get(o.id) ?? [], same = r.find((x) => x.size === l.size); if (same) same.qty += good; else r.push({ productId: l.productId, size: l.size, color: o.spec.color, qty: good }); this.ready.set(o.id, r); }
    }
    for (const o of this.orders) { const have = (this.ready.get(o.id) ?? []).reduce((a, l) => a + l.qty, 0); if (!have) continue; const all = !o.lines.some((l) => l.left > 0) && this.lots.every((l) => l.orderId !== o.id || l.done); if (all || (!this.sent.has(o.id) && have >= o.spec.qty * 0.4)) await this.ship(o, d, all); }
    await this.books(d);
    if ([9, 17, 24].includes(daysBetween(k.first, d))) await k.api("POST", "/api/machine-logs", { date: d, kind: "loadshedding", minutes: k.rnd(3, 9) * 15 });
  }
  async finish(workers: { id: string; name: string; step: string }[]) {
    const { k, s } = this, ago = (n: number) => addDays(k.today, -n), ms = (await k.api("GET", "/api/machines")).machines, live = this.lots.filter((l) => !l.done && !l.out);
    await k.api("POST", "/api/machine-logs", { machineId: ms[1].id, date: ago(11), kind: "breakdown", minutes: 180, note: "মোটর পুড়েছে" }); await k.api("POST", "/api/machine-logs", { machineId: ms[1].id, date: ago(10), kind: "fixed", cost: taka(1800), note: "মোটর বদল" }); await k.api("POST", "/api/machine-logs", { machineId: ms[3].id, date: ago(12), kind: "service", cost: taka(650) }); await k.api("POST", "/api/machine-logs", { machineId: ms[0].id, date: ago(1), kind: "breakdown", minutes: 90, note: "সুই বার বাঁকা" });
    for (const [a, l, c] of [[15, 12, 1320], [4, 9, 990]] as const) await k.api("POST", "/api/machine-logs", { date: ago(a), kind: "generator", litresM: qty(l), cost: taka(c) });
    for (const [i, [reason, q, cost]] of ([[k.kind === "shoe" ? "সোল আলগা" : "সেলাই বাঁকা", 6, 90], ["দাগ লেগেছে", 3, 0], ["সাইজ ভুল কাটা", 4, 120]] as [string, number, number][]).entries()) await k.api("POST", "/api/quality", { date: ago(3 + i * 4), lotId: this.lots[i + 2]?.id, stepId: k.step(workers[i * 3]!.step || workers[0]!.step), workerId: i === 1 ? null : workers[i * 3]!.id, reason, qtyM: qty(q), repairCost: taka(cost) });
    if (live.length > 1) { const l = live[1]!; await k.api("POST", `/api/lots/${l.id}/move`, { to: "paused", reason: k.kind === "shoe" ? "মেরুন রেক্সিন শেষ" : "মিলানো সুতা নেই" }); await k.api("POST", "/api/stock/requests", { materialId: this.mats.get(s.mats[1]!.name)!.id, lotId: l.id, qtyM: qty(8) }); await db.tenant(k.id, (tx) => tx.lot.update({ where: { id: l.id }, data: { statusAt: new Date(Date.now() - 52 * 3_600_000) } })); }
    if (live[0]) for (const w of workers.filter((x) => x.step)) { const id = k.step(w.step); if (live[0].steps.includes(id)) await k.api("POST", "/api/assignments", { lotId: live[0].id, stepId: id, workerId: w.id, date: k.today, targetM: qty(k.kind === "shoe" ? 25 : 60) }); }
    for (const l of live.slice(-2)) if (!(l.used[l.steps[0]!] ?? 0)) await k.api("POST", `/api/lots/${l.id}/bundles`, { eachM: qty(20) });
    const inv = (await k.api("GET", "/api/invoices")).at(-1); if (inv) { const back = (await k.api("GET", `/api/invoices/${inv.id}/returnable`))[0]; await k.api("POST", "/api/returns", { id: uuid(), invoiceId: inv.id, date: ago(2), lines: [{ productId: back.productId, size: back.size, color: back.color, qtyM: qty(6), goodM: qty(4) }], reason: "সাইজে গরমিল" }); }
    for (const [i, [q, on, pct]] of ([[1200, "cost", 20], [800, "price", 15]] as const).entries()) { const p = k.products[i], plan = await k.api("GET", `/api/quotes/plan?productId=${p.id}&qtyM=${qty(q)}`); await k.api("POST", "/api/quotes", { partyName: s.buyers[i + 1], date: ago(6 - i * 3), productId: p.id, product: p.name, unit: p.unit, size: null, qtyM: qty(q), material: plan.material, wage: plan.wage, sub: plan.sub, overhead: plan.overhead, other: taka(1500), pct, on, price: null, days: 15, note: "অর্ডারের সঙ্গে ২০% অগ্রিম।" }); }
    const c = async (date: string, off: number, note: string | null) => { const { expected } = await k.api("GET", `/api/cash/expected?accountId=${this.cash}&date=${date}`); await k.api("POST", "/api/cash/count", { accountId: this.cash, date, counted: expected - taka(off), note, adjust: off !== 0 }); };
    await c(ago(4), 50, "খুচরা চা খরচ লেখা হয়নি"); await c(ago(1), 0, null);
    // লেখার সময় সবই এইমাত্র; আটকে থাকার হিসাব ঠিক দেখাতে কাজের দিনের বিকেল বসে
    await db.tenant(k.id, async (tx) => { await tx.$executeRaw`UPDATE "WorkEntry" SET "receivedAt" = ("date" || ' 11:30')::timestamp WHERE "factoryId" = current_factory() AND "date" < ${k.today}`; await tx.$executeRaw`UPDATE "Lot" l SET "startDate" = w.d FROM (SELECT "lotId", min("date") AS d FROM "WorkEntry" WHERE "factoryId" = current_factory() AND "lotId" IS NOT NULL GROUP BY 1) w WHERE w."lotId" = l."id" AND l."factoryId" = current_factory()`; await tx.$executeRaw`UPDATE "Lot" SET "statusAt" = ("startDate" || ' 03:00')::timestamp WHERE "factoryId" = current_factory() AND "status" = 'running' AND "startDate" IS NOT NULL`; });
    // গত মাস বন্ধ, যদি তার সব মজুরি চূড়ান্ত হয়ে থাকে
    if (Number(k.today.slice(8)) >= 9) await k.api("POST", "/api/periods/close", { kind: "month", period: addMonths(k.today, -1).slice(0, 7), confirm: true });
  }
}
