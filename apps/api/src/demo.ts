import { randomUUID as uuid } from "node:crypto";
import { addDays, bn, dhaka, qty, rate4, taka, weekday, weekStartOf } from "@k/core";
import { api } from "./app.ts";
import { db } from "./lib/db.ts";
import { createFactory } from "./lib/setup.ts";
import { newSession } from "./lib/session.ts";
/**
 * দুটি ডেমো কারখানা, এক মাসের বাস্তবসম্মত তথ্য। সব লেখা আসল API দিয়েই যায়, তাই হিসাব আসল নিয়মেই হয়।
 * নাম সব বানানো; মোবাইল, NID বা ছবি ইচ্ছা করেই নেই।
 */
export interface Demo { id: string; kind: string; today: string; api<T = any>(method: string, path: string, body?: unknown): Promise<T>; rnd(a: number, b: number): number; products: any[]; step(name: string): string; workers: { id: string; name: string; step: string }[] }
const seeded = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
interface Plan { name: string; owner: string; teams: string[]; rates: Record<string, Record<string, string>>; people: [name: string, step: string, team: number, perDay: number, type?: "piece" | "daily" | "monthly" | "mixed", tk?: number, gender?: string][] }
const PLANS: Record<string, Plan> = {
  shoe: {
    name: "পদ্মা সু ওয়ার্কস (ডেমো)", owner: "মো. আনিসুর রহমান", teams: ["আপার লাইন", "বটম লাইন"],
    rates: { "পুরুষের স্যান্ডেল": { "কাটিং": "6.50", "আপার সেলাই": "24", "লাস্টিং": "18", "সোল লাগানো": "15.50", "ফিনিশিং": "9", "প্যাকিং": "4.25" }, "লেডিস জুতা": { "কাটিং": "7.75", "আপার সেলাই": "28.50", "লাস্টিং": "20", "সোল লাগানো": "17", "ফিনিশিং": "10.50", "প্যাকিং": "4.50" } },
    people: [["রহিম উদ্দিন", "কাটিং", 0, 92], ["শফিকুল ইসলাম", "কাটিং", 0, 86], ["সালমা বেগম", "আপার সেলাই", 0, 26, "piece", 0, "f"], ["রোকেয়া খাতুন", "আপার সেলাই", 0, 24, "piece", 0, "f"], ["নাসিমা আক্তার", "আপার সেলাই", 0, 25, "piece", 0, "f"], ["জাহাঙ্গীর আলম", "আপার সেলাই", 0, 29], ["মিজানুর রহমান", "আপার সেলাই", 0, 27], ["বিল্লাল হোসেন", "লাস্টিং", 1, 36], ["কামাল হোসেন", "লাস্টিং", 1, 34], ["ইমরান হোসেন", "লাস্টিং", 1, 33], ["আব্দুল কুদ্দুস", "সোল লাগানো", 1, 41], ["সোহেল রানা", "সোল লাগানো", 1, 39], ["মনির হোসেন", "সোল লাগানো", 1, 38], ["শাহিনা পারভীন", "ফিনিশিং", 1, 58, "piece", 0, "f"], ["আমেনা বেগম", "ফিনিশিং", 1, 55, "piece", 0, "f"], ["রুবেল মিয়া", "প্যাকিং", 1, 110, "mixed", 7500], ["তানভীর আহমেদ", "", 0, 0, "monthly", 16500], ["হাশেম আলী", "", 1, 0, "daily", 550], ["জরিনা বেগম", "", 1, 0, "daily", 450, "f"]],
  },
  sewing: {
    name: "মেঘনা ফ্যাশন (ডেমো)", owner: "সেলিনা আক্তার", teams: ["এ লাইন", "বি লাইন"],
    rates: { "পোলো শার্ট": { "কাটিং": "3.20", "সেলাই": "14.50", "ওভারলক": "6.25", "বোতাম ও ঘর": "4", "আয়রন": "3.50", "প্যাকিং": "2.10" }, "টি-শার্ট": { "কাটিং": "2.40", "সেলাই": "9.75", "ওভারলক": "4.80", "আয়রন": "2.60", "প্যাকিং": "1.80" } },
    people: [["আবুল কালাম", "কাটিং", 0, 185], ["ফিরোজ মিয়া", "কাটিং", 1, 178], ["শিউলি আক্তার", "সেলাই", 0, 44, "piece", 0, "f"], ["রুনা লায়লা", "সেলাই", 0, 42, "piece", 0, "f"], ["মরিয়ম বেগম", "সেলাই", 0, 40, "piece", 0, "f"], ["পারুল বেগম", "সেলাই", 0, 45, "piece", 0, "f"], ["জেসমিন নাহার", "সেলাই", 1, 43, "piece", 0, "f"], ["তাসলিমা খাতুন", "সেলাই", 1, 39, "piece", 0, "f"], ["হালিমা আক্তার", "সেলাই", 1, 41, "piece", 0, "f"], ["সাইফুল ইসলাম", "সেলাই", 1, 47], ["রাশিদা বেগম", "ওভারলক", 0, 96, "piece", 0, "f"], ["লাভলী আক্তার", "ওভারলক", 1, 92, "piece", 0, "f"], ["নুরজাহান বেগম", "ওভারলক", 1, 90, "piece", 0, "f"], ["শারমিন সুলতানা", "বোতাম ও ঘর", 0, 132, "piece", 0, "f"], ["আরিফ হোসেন", "আয়রন", 0, 170], ["দেলোয়ার হোসেন", "আয়রন", 1, 165], ["ময়না খাতুন", "প্যাকিং", 0, 230, "piece", 0, "f"], ["কহিনুর বেগম", "প্যাকিং", 1, 225, "piece", 0, "f"], ["মাহমুদুল হাসান", "", 0, 0, "monthly", 18500], ["জামাল উদ্দিন", "", 0, 0, "daily", 520], ["সখিনা বিবি", "", 1, 0, "daily", 430, "f"], ["রফিকুল ইসলাম", "", 1, 0, "monthly", 14000]],
  },
};
const MEMBERS: [string, string][] = [["manager", "রেজাউল করিম"], ["supervisor", "আলমগীর হোসেন"], ["accountant", "ফারহানা ইয়াসমিন"], ["storekeeper", "শামসুল হক"]];
export async function buildDemo(kind: string, more?: (d: Demo) => Promise<void>): Promise<string> {
  const p = PLANS[kind]!, today = dhaka(Date.now()).date, r = seeded(kind.length * 7919 + 17), rnd = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const old = await db.platform.factory.findMany({ where: { ownerExternalId: { startsWith: `demo-${kind}#` } } });
  const owner = await db.platform.ownerAccount.upsert({ where: { externalId: "demo-" + kind }, create: { externalId: "demo-" + kind, name: p.owner }, update: { name: p.owner } });
  const f = await createFactory({ ownerExternalId: `demo-${kind}#${uuid()}`, owner, name: p.name, kind, isDemo: false });
  // তৈরি শেষ না হওয়া পর্যন্ত ডেমোর তালিকায় আসে না
  await db.platform.factory.update({ where: { id: f.id }, data: { createdAt: new Date(Date.now() - 60 * 86_400_000), setupStep: 9 } });
  await db.platform.subscription.create({ data: { factoryId: f.id, source: "manual", package: "both", trial: false, workerLimit: 150, startsAt: new Date(Date.now() - 60 * 86_400_000), endsAt: new Date(Date.now() + 3650 * 86_400_000) } });
  const m = await db.tenant(f.id, (tx) => tx.member.findFirstOrThrow({ where: { role: "owner" } }));
  const s = await newSession({ factoryId: f.id, memberId: m.id, client: "web", days: 1 });
  const go = async (method: string, path: string, body?: unknown) => { const x = await api.request(path, { method, headers: { "Content-Type": "application/json", cookie: `ks=${s.token}`, "x-k": "1" }, body: body === undefined ? undefined : JSON.stringify(body) }), j = await x.json(); if (x.status !== 200) throw new Error(`${method} ${path} ${x.status} ${JSON.stringify(j).slice(0, 400)}`); return j as any; };
  const start = addDays(today, -40), first = weekStartOf(addDays(today, -30), 6);
  const teams: string[] = []; for (const name of p.teams) teams.push((await go("POST", "/api/teams", { name })).id as string);
  await db.tenant(f.id, async (tx) => { for (const [role, name] of MEMBERS) await tx.member.create({ data: { name, role, teamIds: role === "supervisor" ? [teams[0]] : [] } as any }); });
  const products = await go("GET", "/api/products"), steps = await go("GET", "/api/steps"), step = (n: string) => steps.find((x: any) => x.name === n).id as string;
  for (const [pn, rs] of Object.entries(p.rates)) for (const [sn, v] of Object.entries(rs)) await go("POST", "/api/rates", { productId: products.find((x: any) => x.name === pn).id, stepId: step(sn), from: addDays(start, -200), rateE4: rate4(v) });
  const shift = (await go("GET", "/api/shifts"))[0].id;
  await db.tenant(f.id, async (tx) => { await tx.product.updateMany({ data: { isSample: false } }); await tx.step.updateMany({ data: { isSample: false } }); });
  const list: { id: string; name: string; step: string; team: number; perDay: number; type: string }[] = [];
  for (const [i, [name, st, team, perDay, type = "piece", tk = 0, gender = "m"]] of p.people.entries()) {
    const monthly = type === "monthly" || type === "mixed", w = await go("POST", "/api/workers", { name, designation: st ? st + " কর্মী" : type === "monthly" ? "ফ্লোর ইনচার্জ" : "হেলপার", teamId: teams[team], shiftId: shift, gender, joinDate: addDays(start, -rnd(60, 1600)), birthDate: addDays(today, -rnd(25, 48) * 365), wageType: type, payCycle: type === "monthly" ? "monthly" : "weekly", consent: true, confirm: ["DUPLICATE", "MINIMUM"], ...(tk ? { wage: monthly ? { basic: taka(Math.round(tk * 0.6)), houseRent: taka(Math.round(tk * 0.3)), medical: taka(tk - Math.round(tk * 0.6) - Math.round(tk * 0.3)) } : { dailyRate: taka(tk) } } : {}), ...(i === 2 ? { oldAdvance: { amount: taka(3000), instalment: taka(500), date: first } } : {}) });
    list.push({ id: w.id, name, step: st, team, perDay, type });
  }
  const names = Object.keys(p.rates), made = (n: string) => products.find((x: any) => x.name === n);
  for (let d = first; d <= today; d = addDays(d, 1)) {
    if (weekday(d) === 5) continue;
    const here: typeof list = [];
    await go("POST", "/api/attendance", { rows: list.map((w) => { const k = r(), status = k < 0.045 ? "absent" : k < 0.065 ? "half" : k < 0.08 ? "leave" : "present", late = status === "present" && r() < 0.08 ? rnd(12, 45) : 0, ot = status === "present" && !w.step && r() < 0.2 ? 60 * rnd(1, 2) : 0; if (status !== "absent" && status !== "leave") here.push(w); return { workerId: w.id, date: d, status, shiftId: shift, lateMin: late, otMin: ot, confirm: true }; }) });
    const rows: any[] = [];
    for (const w of here) if (w.step) {
      const mix = r() < 0.25 && p.rates[names[1]!]![w.step], share = mix ? 0.5 : 1, half = 0.86 + r() * 0.24, main = Math.floor((weekday(d) + w.team) % 3 === 0 && p.rates[names[1]!]![w.step] ? 1 : 0);
      for (const [j, pn] of (mix ? [names[main]!, names[1 - main]!] : [names[main]!]).entries()) {
        const good = Math.max(1, Math.round(w.perDay * share * half) - j), bad = r() < 0.12 ? rnd(1, 2) : 0, sizes = made(pn).sizes as string[];
        rows.push({ id: uuid(), date: d, workerId: w.id, productId: made(pn).id, stepId: step(w.step), size: sizes.length ? sizes[rnd(0, sizes.length - 1)] : null, goodM: qty(good), rejectM: qty(bad), rejectReason: bad ? (["worker", "material", "machine"] as const)[rnd(0, 2)] : null, source: "grid", confirm: true });
      }
    }
    for (const row of rows) await go("POST", "/api/work", row);
  }
  // অগ্রিম, জরিমানা ও প্রতি সপ্তাহের মজুরি; শেষ সপ্তাহ মালিকের অনুমোদনের অপেক্ষায় থাকে
  const cash = (await go("GET", "/api/accounts"))[0].id;
  for (const [i, k, after, tk] of [[3, "advance", 3, 1500], [7, "advance", 9, 2000], [10, "loan", 5, 6000], [14, "advance", 16, 1000]] as const) { const l = await go("POST", "/api/loans", { id: uuid(), workerId: list[i]!.id, kind: k, date: addDays(first, after), amount: taka(tk), instalment: taka(k === "loan" ? 500 : tk / 2), reason: k === "loan" ? "ঘর মেরামত" : "সংসারের খরচ", accountId: cash, confirm: true }); if (l.status === "asked") await go("POST", `/api/loans/${l.id}/decide`, { ok: true }); }
  for (let a = first; addDays(a, 6) < today; a = addDays(a, 7)) {
    const run = await go("POST", "/api/runs", { cycle: "weekly", from: a, to: addDays(a, 6) }), latest = addDays(a, 13) >= today, before = addDays(a, 20) >= today;
    await go("POST", `/api/runs/${run.id}/move`, { to: "checked" });
    if (latest) continue;
    await go("POST", `/api/runs/${run.id}/move`, { to: "approved" });
    const slips = (await go("GET", `/api/runs/${run.id}`)).slips.filter((x: any) => Number(x.net) > 0);
    await go("POST", `/api/runs/${run.id}/pay`, { date: addDays(a, 7), method: "cash", accountId: cash, items: slips.map((x: any, i: number) => ({ slipId: x.id, amount: before && i === 4 ? Math.floor(Number(x.net) / 200_00) * 100_00 : Number(x.net) })) });
  }
  await more?.({ id: f.id, kind, today, api: go, rnd, products, step, workers: list });
  await db.platform.session.deleteMany({ where: { factoryId: f.id } });
  await db.platform.factory.update({ where: { id: f.id }, data: { isDemo: true } });
  for (const o of old) { await db.platform.factory.update({ where: { id: o.id }, data: { deletedAt: new Date(), purgeAt: new Date(Date.now() - 60_000) } }); await db.platform.$executeRaw`SELECT purge_factory(${o.id}::uuid)`; }
  return `${p.name}: ${bn(list.length)} জন শ্রমিক, ${first} থেকে ${today}`;
}
export async function seedDemo() { const out: string[] = []; for (const k of Object.keys(PLANS)) out.push(await buildDemo(k)); return out; }
