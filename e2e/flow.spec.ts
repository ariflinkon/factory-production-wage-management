import { expect, test, type Page } from "@playwright/test";
import { APP, appIn, btn, day, owner, setup, WEB, webIn } from "./kit.ts";
/** চলতি সপ্তাহ। সপ্তাহের শেষ দিনে (শুক্রবার) পুরো সপ্তাহই থাকে, তাই "আজ পর্যন্ত" লেখা তখন দেখায় না; দুই ক্ষেত্রেই মেয়াদ আজকের তারিখে শেষ। */
const thisWeek = (p: Page) => new Date(`${day(0)}T00:00:00Z`).getUTCDay() === 5 ? p.locator("button.choice").filter({ hasText: new RegExp(`– ${digits(day(0).split("-").reverse().join("/"))}$`) }) : btn(p, /আজ পর্যন্ত/);
const digits = (s: string) => s.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[+d]!);
/** সেটআপ থেকে মজুরি পরিশোধ ও স্লিপ, শুধু পর্দা চেপে */
async function whole(p: Page) {
  await setup(p); await btn(p, "সেটআপ শেষ").click();
  await expect(p.getByText("আজকের ভালো পিস")).toBeVisible();
  await p.getByRole("link", { name: "হাজিরা" }).first().click();
  await expect(p.getByRole("heading", { name: "হাজিরা" })).toBeVisible();
  if (await btn(p, /বাকি সবাই উপস্থিত/).count()) await btn(p, /বাকি সবাই উপস্থিত/).first().click();
  await p.goto(p.url().replace(/\/attendance.*/, "/work/new"));
  await p.getByText("শ্রমিক বা দল বাছুন").click(); await btn(p, /রহিমা/).click();
  await p.getByText("পণ্য ও ধাপ বাছুন").click(); await btn(p, "পোলো শার্ট").click(); await btn(p, "কাটিং").click();
  for (const k of ["৫", "০"]) await btn(p, k).click();
  await btn(p, "জমা দিন").click(); await expect(p.getByRole("status").filter({ hasText: "রহিমা: কাটিং, ৫০" })).toBeVisible();
  await p.goto(p.url().replace(/\/work\/new.*/, "/advances?new=1"));
  await btn(p, /^করিম/).click();
  await p.getByLabel("টাকা", { exact: true }).fill("100"); await btn(p, /^(অগ্রিম দিন|সেভ করুন)$/).last().click();
  await expect(p.getByText("করিম").first()).toBeVisible();
  await p.goto(p.url().replace(/\/advances.*/, "/wages?new=1"));
  await thisWeek(p).click(); await btn(p, "হিসাব করুন").click();
  await p.waitForURL(/wages\/run\?id=/); await expect(p.getByText("হাতে দিতে হবে")).toBeVisible();
  for (const b of ["যাচাই করেছি", "হিসাব চূড়ান্ত করুন"]) { await btn(p, b).first().click(); await btn(p, "হ্যাঁ, করুন").click(); }
  await p.getByRole("tab", { name: "টাকা দিন" }).click(); await btn(p, /জনকে .* দিলাম$/).click(); await btn(p, "হ্যাঁ, করুন").click();
  await expect(p.getByText("পুরো দেওয়া").first()).toBeVisible();
}
test("T37 শুধু ওয়েব: সেটআপ থেকে পরিশোধ ও স্লিপ", async ({ page, context }) => {
  const o = await owner("cloud"); await webIn(page, o.id); await whole(page);
  await page.getByRole("tab", { name: "স্লিপ" }).click(); await btn(page, "করিম").click(); await btn(page, /স্লিপ|প্রিন্ট/).last().click();
  const [r] = await Promise.all([context.waitForEvent("response", (r) => /\/api\/slips\/.*file/.test(r.url())), btn(page, /^(প্রিন্ট|PDF খুলুন|প্রিন্ট করুন|খুলুন)/).last().click()]);
  expect(r.status()).toBe(200); expect(r.headers()["content-type"]).toContain("pdf");
});
test("T37 শুধু মোবাইল অ্যাপ: সেটআপ থেকে পরিশোধ ও স্লিপ", async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, locale: "bn-BD" }), page = await c.newPage();
  await appIn(page, "mobile"); await whole(page);
  expect(page.url()).toContain(APP);
  await page.getByRole("tab", { name: "স্লিপ" }).click(); await btn(page, "করিম").click(); await btn(page, /স্লিপ|প্রিন্ট/).last().click();
  const [r] = await Promise.all([c.waitForEvent("response", (r) => /\/api\/slips\/.*file/.test(r.url()) && r.request().method() === "GET"), btn(page, /^(প্রিন্ট|PDF খুলুন|প্রিন্ট করুন|খুলুন)/).last().click()]);
  expect(r.status()).toBe(200);
  // অ্যাপে দাম বা কেনার লিংক নেই
  await page.goto(`${APP}/more`); await expect(page.getByRole("heading", { level: 1 })).toContainText("মালিক");
  await expect(page.locator('a[href*="package"], a[href*="/about"]')).toHaveCount(0); expect(await page.content()).not.toContain("নবায়ন");
  await c.close();
});
test("T32 ক্লাউড প্যাকেজে অ্যাপ বন্ধ, বার্তায় দাম বা লিংক নেই", async ({ page }) => {
  await appIn(page, "cloud"); await expect(page.getByText("আপনার প্যাকেজে মোবাইল অ্যাপ নেই", { exact: false })).toBeVisible();
  const text = await page.locator("body").innerText(); expect(text).not.toMatch(/৳|দাম|কিনুন|geckox\.net/i); await expect(page.locator('a[href^="http"]')).toHaveCount(0);
});

test("T11 সুপারভাইজার লাভ, মজুরি বা বেতন পর্দায় বা জবাবে কোথাও পায় না", async ({ browser }) => {
  const oc = await browser.newContext({ locale: "bn-BD" }), op = await oc.newPage(), o = await owner("both"); await webIn(op, o.id); await setup(op); await btn(op, "সেটআপ শেষ").click(); await expect(op.getByText("আজকের ভালো পিস")).toBeVisible();
  const api = (m: string, u: string, b?: object) => op.evaluate(async ([m, u, b]) => (await fetch(u as string, { method: m as string, headers: { "Content-Type": "application/json", "x-k": "1" }, body: b ? JSON.stringify(b) : undefined })).json(), [m, u, b] as const);
  const team = await api("POST", "/api/teams", { name: "দল ক" }), ws = await api("GET", "/api/workers"), w = ws.find((x: any) => x.name === "রহিমা");
  await api("PUT", `/api/workers/${w.id}`, { name: w.name, joinDate: w.joinDate, teamId: team.id, wageType: "piece", payCycle: "weekly" });
  const s = await api("POST", "/api/staff", { name: "সুপার", role: "supervisor", teamIds: [team.id], pin: "975310" }), pair = await api("POST", "/api/devices/pair", { client: "app", memberIds: [s.id] });
  const c = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, locale: "bn-BD" }), p = await c.newPage(), seen: string[] = [];
  p.on("response", async (r) => { if (r.url().includes("/api/")) seen.push(r.url() + " " + (await r.text().catch(() => ""))); });
  await p.goto(`${APP}/join`); await p.getByLabel("অথবা কোডটি লিখুন").fill(pair.code ?? pair.url.split("#")[1]); await btn(p, "যুক্ত করুন").click();
  for (const k of "৯৭৫৩১০") await btn(p, k).click();
  await expect(p.getByRole("link", { name: "কাজ জমা" })).toBeVisible();
  // ৪ চাপে জমা: কাজ জমা → শ্রমিক → সংখ্যা → জমা (আগের কাজ নিজে বসে)
  const today = new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10), pr = (await api("GET", "/api/products"))[0]; await api("POST", "/api/work", { id: crypto.randomUUID(), date: today, workerId: w.id, productId: pr.id, stepId: pr.steps[0], goodM: 5000 });
  await p.goto(`${APP}/work/new`); await p.getByText("শ্রমিক বা দল বাছুন").click(); await btn(p, /রহিমা/).click(); await btn(p, "৭").click(); await btn(p, "জমা দিন").click();
  await expect(p.getByRole("status").filter({ hasText: "রহিমা" })).toBeVisible();
  // নেট ছাড়া জমা, তারপর নিজে যায়
  await c.setOffline(true); await p.getByText("শ্রমিক বা দল বাছুন").click(); await btn(p, /রহিমা/).click(); await btn(p, "৯").click(); await btn(p, "জমা দিন").click(); await expect(p.getByText("ফোনে আছে").first()).toBeVisible();
  await c.setOffline(false); await expect.poll(async () => (await api("GET", `/api/work?from=${today}&to=${today}`)).length, { timeout: 40_000 }).toBe(4);
  for (const u of ["/", "/attendance", "/work", "/workers", "/more", "/wages", "/advances", "/rates", "/settings", "/audit", "/registers", `/workers/view?id=${w.id}`]) { await p.goto(APP + u); await p.waitForLoadState("networkidle"); expect(await p.locator("body").innerText(), u).not.toMatch(/৳/); }
  for (const x of seen) expect(x.slice(0, 200) + x.replace(/"(goodM|rejectM|repairM)":\d+/g, "")).not.toMatch(/"(net|gross|rateE4|basic|dailyRate|hourlyRate|profit|cost|salePrice|due|advance|amount)":\s*-?[1-9]/);
  await oc.close(); await c.close();
});
test("T12 চ্যানেল বন্ধ: চিহ্ন নেই; লোগো বদলালে কাস্টমার নতুনটি দেখে; GeckoX-এর রং বা লোগো নেই", async ({ browser }) => {
  const oc = await browser.newContext({ locale: "bn-BD" }), op = await oc.newPage(), o = await owner("both"); await webIn(op, o.id);
  await op.evaluate(() => sessionStorage.setItem("later", "1"));
  for (const u of ["/", "/staff", "/settings", "/wages", "/more", "/workers"]) { await op.goto(u); await op.waitForLoadState("networkidle"); expect(await op.locator("main").innerText(), u).not.toMatch(/SMS|Business API|অটো বার্তা/); }
  expect((await op.request.post("/api/messages", { headers: { "x-k": "1" }, data: { channel: "sms", to: "01712345678", body: "x" } })).status()).toBe(404);
  const ac = await browser.newContext({ locale: "bn-BD" }), ap = await ac.newPage(); await webIn(ap, 1, "admin");
  await ap.goto("/admin#brand"); await ap.getByLabel("নাম (বাংলা)").fill("হিসাব ঘর");
  for (const i of [0, 1]) await ap.locator('input[type="file"]').nth(i).setInputFiles({ name: "l.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64") });
  await btn(ap, "ব্র্যান্ড সেভ করুন").click(); await expect(ap.getByText("ব্র্যান্ড বদলেছে")).toBeVisible();
  await op.goto("/"); await expect(op.getByAltText("হিসাব ঘর").first()).toBeVisible(); await expect(op).toHaveTitle("হিসাব ঘর");
  await op.goto("/about"); const css = await op.evaluate(() => [...document.querySelectorAll("*")].flatMap((e) => { const s = getComputedStyle(e); return [s.color, s.backgroundColor, s.borderTopColor]; }).join(" ")); expect(css).toContain("194, 72, 10");
  expect(await op.locator('img[src*="gecko" i]').count()).toBe(0);
  await ap.goto("/admin#switches"); await expect(ap.getByText("সেট করা হয়নি").first()).toBeVisible();
  await oc.close(); await ac.close();
});
test("ধীর নেটে শ্রমিকের তালিকা দেরিতে এলেও বেছে নেওয়া মেয়াদ বদলায় না", async ({ page }) => {
  const o = await owner("cloud"); await webIn(page, o.id); await setup(page);
  await page.route("**/api/workers", async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); });
  const late = page.waitForResponse((r) => r.url().endsWith("/api/workers"));
  await page.goto(`${WEB}/wages?new=1`); const now = thisWeek(page); await now.click();
  await late; await page.waitForTimeout(300); await expect(now).toHaveAttribute("aria-pressed", "true");
});
test("চালান, বিল, টাকা পাওয়া, খরচ ও রিপোর্ট পর্দা থেকে; শেয়ার লিংকে শুধু বিল", async ({ browser }) => {
  const c = await browser.newContext({ locale: "bn-BD" }), p = await c.newPage(), o = await owner("both"); await webIn(p, o.id); await setup(p); await btn(p, "সেটআপ শেষ").click(); await expect(p.getByText("আজকের ভালো পিস")).toBeVisible();
  const api = (m: string, u: string, b?: object) => p.evaluate(async ([m, u, b]) => { const r = await fetch(u as string, { method: m as string, headers: { "Content-Type": "application/json", "x-k": "1" }, body: b ? JSON.stringify(b) : undefined }), j = await r.json(); if (!r.ok) throw new Error(JSON.stringify(j)); return j; }, [m, u, b] as const);
  await api("PUT", "/api/settings", { mode: "full", modules: ["orders", "production", "stock", "costing", "sales", "cash"] });
  await api("POST", "/api/parties", { kind: "buyer", name: "রূপালী স্টোর" });
  await p.goto(`${WEB}/sales`); await p.getByRole("tab", { name: "তৈরি মাল" }).click(); await btn(p, /আগের মাল বা গুনে/).click();
  await btn(p, "বাছুন").last().click(); await btn(p, /পোলো শার্ট/).last().click(); await p.getByLabel("কত", { exact: true }).fill("100"); await btn(p, "সেভ করুন").last().click(); await expect(p.getByRole("cell", { name: /পোলো শার্ট/ })).toBeVisible();
  await p.goto(`${WEB}/sales/deliver`); await p.getByLabel("কার কাছে").selectOption({ label: "রূপালী স্টোর" }); await btn(p, "বাছুন").last().click(); await btn(p, /পোলো শার্ট/).last().click();
  await p.getByLabel(/^কত/).fill("40"); await p.getByLabel("প্রতিটির দাম (৳)").fill("250"); await expect(p.getByText("বিল ৳১০,০০০.০০")).toBeVisible(); await btn(p, "চালান সেভ করুন").click();
  await expect(btn(p, "WhatsApp-এ লিংক পাঠান")).toBeVisible();
  await p.goto(`${WEB}/sales`); await expect(p.locator(".tally").getByText("৳১০,০০০.০০").first()).toBeVisible(); await btn(p, "রূপালী স্টোর").click();
  await btn(p, "টাকা লেনদেন লিখুন").click(); await p.getByLabel("টাকা", { exact: true }).fill("4000"); await btn(p, "সেভ করুন").last().click(); await expect(p.locator(".tally").getByText("৳৬,০০০.০০").first()).toBeVisible();
  await p.goto(`${WEB}/cash`); await btn(p, "খরচ লিখুন").click(); await btn(p, "গাড়িভাড়া").click(); await p.getByLabel("টাকা", { exact: true }).fill("500"); await btn(p, "সেভ করুন").last().click(); await expect(p.getByText("৳৩,৫০০.০০").first()).toBeVisible();
  await p.goto(`${WEB}/reports`); await btn(p, "খাতার মিল").click(); await expect(p.getByRole("cell", { name: "বিল", exact: true })).toBeVisible();
  const i = (await api("GET", "/api/invoices"))[0], l = await api("POST", "/api/share", { kind: "invoice", id: i.id }), g = await browser.newContext({ locale: "bn-BD" }), q = await g.newPage();
  await q.goto(`${WEB}/s#${l.token ?? l.url.split("#")[1]}`); await expect(q.getByRole("heading", { name: "বিল ১" })).toBeVisible(); await expect(q.getByText("৳১০,০০০.০০").first()).toBeVisible();
  await g.close(); await c.close();
});
test("ফ্লোরের TV কোড দিয়ে চালু ও বন্ধ; ইউনিট ও বদলি", async ({ page, browser }) => {
  const o = await owner("both"); await webIn(page, o.id); await setup(page); await btn(page, "সেটআপ শেষ").click();
  await page.evaluate(async () => { await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json", "x-k": "1" }, body: JSON.stringify({ mode: "full", modules: ["orders", "production", "units"] }) }); });
  await page.goto("/units"); for (const u of ["মিরপুর", "সাভার"]) { await btn(page, "নতুন ইউনিট").first().click(); await page.getByLabel("ইউনিটের নাম").fill(u); await btn(page, "সেভ করুন").click(); await expect(btn(page, new RegExp(u))).toBeVisible(); }
  await btn(page, "শ্রমিক বদলি").click(); await page.getByLabel("কোন ইউনিটে যাবেন").selectOption({ label: "সাভার" }); await page.getByLabel(/করিম/).check(); await btn(page, /১ জনকে বদলি/).click(); await expect(page.getByText("ইউনিট ছাড়া থেকে সাভার")).toBeVisible();
  const c = await browser.newContext({ viewport: { width: 1920, height: 1080 } }), tv = await c.newPage(); await tv.goto(`${WEB}/tv`); const code = (await tv.locator(".tv-code").innerText()).replace(/\D/gu, (x) => (x >= "০" && x <= "৯" ? String("০১২৩৪৫৬৭৮৯".indexOf(x)) : ""));
  await page.goto("/tv-setup"); await btn(page, "TV যোগ করুন").first().click(); await page.getByLabel("কোথায় লাগবে").fill("সেলাই ফ্লোর"); await page.getByLabel(/৬ সংখ্যার কোড/).fill(code); await btn(page, "TV চালু করুন").click();
  await expect(tv.getByText("আজকের কাজ")).toBeVisible({ timeout: 15_000 }); await expect(tv.locator(".tv li").first()).toContainText("১০০"); expect(await tv.content()).not.toContain("করিম"); expect(tv.url()).not.toContain("?");
  await btn(page, "বন্ধ করুন").click(); await btn(page, "হ্যাঁ, করুন").click(); await expect(page.getByText("কোনো TV যোগ করা নেই")).toBeVisible(); await tv.reload(); await expect(tv.locator(".tv-code")).toBeVisible(); await c.close();
});
test("AI ডিফল্ট লুকানো; চালু হলে সম্মতি, খসড়া, মানুষ দেখে জমা", async ({ page }) => {
  const o = await owner("both"); await webIn(page, o.id); await setup(page); await btn(page, "সেটআপ শেষ").click(); await expect(page.getByRole("link", { name: "খাতার ছবি ও ভয়েস" })).toHaveCount(0);
  await fetch(`${APP}/__ai?on=1`); await page.goto("/ai"); await expect(page.getByRole("link", { name: "খাতার ছবি ও ভয়েস" }).first()).toBeVisible(); await btn(page, "আমি রাজি, চালু করুন").click();
  await btn(page, "মুখে বলুন").click(); await page.getByLabel(/যা বলা হলো/).fill("রহিমা কাটিং তিরিশ পিস"); await btn(page, "খসড়া বানান").click();
  await expect(page.getByText("এখনো জমা হয়নি", { exact: false })).toBeVisible(); const rows = page.locator("section[aria-label]"); await expect(rows).toHaveCount(2); await expect(rows.nth(1).getByText("মিলিয়ে দেখুন")).toBeVisible(); await expect(btn(page, /মিলিয়েছি/)).toBeDisabled();
  await rows.nth(1).getByLabel("শ্রমিক").selectOption({ index: 3 }); await btn(page, /মিলিয়েছি/).click(); if (await btn(page, /মিলিয়েছি/).count()) await btn(page, /মিলিয়েছি/).click({ timeout: 3000 }).catch(() => undefined);
  await expect(page.getByText("আগে মালিকের", { exact: false })).toHaveCount(0); await page.goto("/work"); await expect(page.locator(".list").getByText("রহিমা")).toBeVisible(); await fetch(`${APP}/__ai?on=0`);
});
