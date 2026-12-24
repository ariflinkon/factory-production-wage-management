// পাবলিক পাতার ছবি আসল ডেমো কারখানা থেকে তোলে। আগে API (:4000) ও ডেমো চালু থাকতে হবে।
import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";
const base = process.env.BASE ?? "http://localhost:4000", out = new URL("../apps/web/public/about/", import.meta.url).pathname;
await mkdir(out, { recursive: true });
const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1200, height: 760 }, deviceScaleFactor: 1.5, locale: "bn-BD" })).newPage();
await p.goto(base + "/privacy");
await p.evaluate(async () => { await fetch("/api/demo", { method: "POST", headers: { "Content-Type": "application/json", "x-k": "1" }, body: JSON.stringify({ kind: "shoe", role: "owner" }) }); });
const shot = (n) => p.screenshot({ path: `${out}${n}.jpg`, type: "jpeg", quality: 78 }), go = async (u) => { await p.goto(base + u, { waitUntil: "networkidle" }); await p.addStyleTag({ content: ".demo-bar{display:none!important}" }); };
const only = process.argv.slice(2), want = (n) => !only.length || only.includes(n);
if (want("book")) { await go("/attendance"); await p.waitForTimeout(300); await shot("book"); }
if (want("work")) { await go("/work/new"); await p.getByText("শ্রমিক বা দল বাছুন").click(); await p.getByRole("button", { name: /সালমা/ }).click(); for (const k of "২৬") await p.getByRole("button", { name: k, exact: true }).click(); await shot("work"); }
if (want("wage")) { await go("/wages"); await p.locator("a.item").nth(1).click(); await p.waitForTimeout(600); await p.locator("tr.go").nth(2).click(); await p.locator("dialog button.how, .dialog button.how").first().click().catch(() => undefined); await shot("wage"); }
if (want("board")) { await go("/board"); await shot("board"); }
if (want("cost")) { await go("/costing"); await p.getByRole("tab", { name: "শেষ হওয়া লট" }).click(); await p.locator("table a").first().click(); await p.getByText("পরিকল্পনা আর আসল").waitFor(); await shot("cost"); }
await b.close();
