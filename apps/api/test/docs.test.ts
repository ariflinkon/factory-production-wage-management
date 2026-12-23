import { afterAll, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { ago, api, db, factory, ok, qty, taka, today } from "./kit.ts";
import { closeBrowser, page, pdf, png } from "../src/print/render.ts";
import { hash } from "../src/lib/crypto.ts";
import { reconcile } from "../src/lib/jobs.ts";
afterAll(async () => { await closeBrowser(); await db.close(); });
const WORDS = ["ক্ষুদ্র", "স্ত্রী", "উৎপাদন", "অগ্রিম", "র‍্যাক"];
const OUT = "../../docs/test-report/files"; mkdirSync(OUT, { recursive: true });
const pub = async (path: string, body: object) => { const r = await api.request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, raw: r, body: await r.clone().json().catch(() => null) as any }; };

describe("কাগজ, Excel ও লিংক", () => {
  it("T30 বিজয় লেখা ও বাংলা অঙ্কের Excel import", async () => {
    const f = await factory();
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("x");
    ws.addRow(["কোড", "নাম", "মোবাইল", "পদ", "যোগদানের তারিখ", "পুরোনো অগ্রিম", "কিস্তি", "বকেয়া"]);
    ws.addRow(["১০১", "iwngv LvZyb", "০১৭১২৩৪৫৬৭৮", "¯¿x Acv‡iUi", "০১/০৩/২০২৪", "৫,০০০", "৫০০", "১,২৫০.৫০"]);
    ws.addRow(["১০২", "রুবেল মিয়া", "০১৭১২৩৪৫৬৭৯", "হেলপার", "15/06/2023", "", "", ""]);
    ws.addRow(["১০৩", "", "", "", "", "", "", ""]);
    ws.getRow(2).getCell(2).font = { name: "SutonnyMJ" }; ws.getRow(2).getCell(4).font = { name: "SutonnyMJ" };
    const file = Buffer.from(await wb.xlsx.writeBuffer() as any).toString("base64");
    const r = await ok(f.owner("POST", "/api/import/read", { file }));
    expect(r.sample[0].slice(1, 4)).toEqual(["রহিমা খাতুন", "০১৭১২৩৪৫৬৭৮", "স্ত্রী অপারেটর"]);
    const pre = await ok(f.owner("POST", "/api/import/workers", { file, map: r.map, opening: ago(1) }));
    expect([pre.good, pre.bad, pre.saved]).toEqual([2, 1, 0]);
    expect(await ok(f.owner("GET", "/api/workers"))).toHaveLength(0);
    const s = await ok(f.owner("POST", "/api/import/workers", { file, map: r.map, opening: ago(1), save: true, skipBad: true }));
    expect(s.saved).toBe(2);
    const w = (await ok(f.owner("GET", "/api/workers"))).find((v: any) => v.code === "101");
    const full = await ok(f.owner("GET", `/api/workers/${w.id}`));
    expect([full.name, full.joinDate, full.due, full.loans[0].left, full.loans[0].instalment]).toEqual(["রহিমা খাতুন", "2024-03-01", taka("1250.50"), taka("5000"), taka("500")]);
    await ok(f.owner("POST", `/api/imports/${s.batchId}/undo`));
    expect(await ok(f.owner("GET", "/api/workers"))).toHaveLength(0);
  });
  it("T30 PDF ও thermal-এ যুক্তাক্ষর ভাঙে না", async () => {
    const b = await chromium.launch(), p = await b.newPage();
    // ভাঙা রূপ (ZWNJ বসানো) আর আসল রূপের ছবি এক হলে বুঝতে হবে যুক্তাক্ষর গড়েনি
    for (const w of WORDS) {
      await p.setContent(page(`<span id="a" style="font-size:60px">${w}</span><br><span id="b" style="font-size:60px">${w.replace(/্/g, "্\u200c")}</span><br><span id="c" style="font-size:60px;font-family:'Anek Bangla'">${w}</span>`));
      await p.evaluate("document.fonts.ready");
      expect(await p.evaluate(`document.fonts.check("60px 'Anek Bangla'", "ক")`)).toBe(true);
      const [a, broken] = [await p.locator("#a").boundingBox(), await p.locator("#b").boundingBox()];
      if (w.includes("্")) expect(a!.width, w).toBeLessThan(broken!.width);
    }
    await b.close();
    const html = page(`<h1>${WORDS.join(", ")}</h1>`);
    const file = await pdf(html), img = await png(html, 58);
    expect(Buffer.from(file.subarray(0, 5)).toString()).toBe("%PDF-");
    expect(Buffer.from(file).toString("latin1")).toMatch(/AnekBangla/);
    writeFileSync(`${OUT}/conjuncts.pdf`, file); writeFileSync(`${OUT}/conjuncts-58mm.png`, img);
  });
  it("স্লিপ সব কাগজে, শেয়ার ও শ্রমিকের লিংক, ভুল জানানো", async () => {
    const f = await factory();
    await f.rate("সেলাই", "4.20");
    const w = await f.worker("স্ত্রী রহিমা", { nid: "1234567890", mobile: "01712345678", designation: "অপারেটর" }), other = await f.worker("অন্যজন");
    await ok(f.work(w.id, "সেলাই", ago(3), 115)); await ok(f.work(other.id, "সেলাই", ago(3), 10));
    const run = await f.run(ago(7), ago(1)), slip = await f.slip(run.id, w.id);
    const link = await ok(f.owner("POST", `/api/workers/${w.id}/link`, {})), token = link.url.split("#")[1];
    expect(Buffer.from(token, "base64url").length).toBeGreaterThanOrEqual(16);
    expect((await pub("/api/public/worker", { token })).body.slips).toHaveLength(0); // খসড়া দেখা যায় না
    await f.approve(run.id);
    for (const [q, type] of [["size=a4", "pdf"], ["size=a5", "pdf"], ["size=58", "pdf"], ["size=80&as=png", "png"], ["size=58&as=escpos", "octet"]] as const) {
      const r = await f.owner("GET", `/api/slips/${slip.id}/file?${q}`);
      expect(r.raw.headers.get("content-type")).toContain(type);
      const bytes = Buffer.from(await r.raw.arrayBuffer()); expect(bytes.length).toBeGreaterThan(1500);
      if (type !== "octet") writeFileSync(`${OUT}/slip-${q.replace(/\W/g, "-")}.${type}`, bytes);
    }
    for (const p of [`/api/runs/${run.id}/slips`, `/api/runs/${run.id}/sign-sheet`, `/api/runs/${run.id}/sheet?format=pdf`, `/api/runs/${run.id}/sheet`, "/api/print/cards", `/api/workers/${w.id}/letter`, ...["wage", "advance", "fine", "leave", "overtime", "worker", "attendance"].flatMap((k) => [`/api/registers/${k}?from=${ago(30)}&to=${today}`, `/api/registers/${k}?from=${ago(30)}&to=${today}&format=xlsx`])]) expect((await f.owner("GET", p)).status, p).toBe(200);
    const mine = (await pub("/api/public/worker", { token })).body, text = JSON.stringify(mine);
    expect([mine.slips[0].net, mine.due]).toEqual([taka("483"), taka("483")]);
    expect(text).not.toMatch(/1234567890|01712345678|অন্যজন/);
    expect((await pub("/api/public/slip", { token, slip: (await f.slip(run.id, other.id)).id })).status).toBe(404);
    expect((await pub("/api/public/slip", { token, slip: slip.id, file: true })).raw.headers.get("content-type")).toBe("application/pdf");
    await pub("/api/public/dispute", { token, date: ago(3), about: "সেলাই", text: "৫ পিস কম লেখা" });
    const [d] = await ok(f.owner("GET", "/api/disputes"));
    const e = (await ok(f.owner("GET", `/api/work?from=${ago(5)}&to=${today}&workerId=${w.id}`)))[0];
    await ok(f.owner("POST", `/api/disputes/${d.id}/answer`, { answer: "ঠিক করা হয়েছে", entryId: e.id, correct: { id: crypto.randomUUID(), goodM: qty(120) } }));
    expect((await pub("/api/public/worker", { token })).body.disputes[0]).toMatchObject({ status: "done", answer: "ঠিক করা হয়েছে" });
    expect(await db.platform.publicLink.count({ where: { tokenHash: hash(token) } })).toBe(1);
    const share = await ok(f.owner("POST", "/api/share", { kind: "slip", id: slip.id }));
    expect((await pub("/api/public/slip", { token: share.url.split("#")[1] })).body.slip.net).toBe(taka("483"));
    expect((await pub("/api/public/worker", { token: share.url.split("#")[1] })).status).toBe(404);
  });
  it("ড্যাশবোর্ড, পুরো export ও রাতের মেলানো", async () => {
    const f = await factory(); await f.rate("সেলাই", "4");
    const w = await f.worker("ক"); await ok(f.work(w.id, "সেলাই", today, 50));
    const d = await ok(f.owner("GET", "/api/dashboard"));
    expect([d.work.goodM, d.week.piece]).toEqual([qty(50), taka("200")]);
    const x = await f.owner("GET", "/api/export/all"); expect(x.status).toBe(200);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await x.raw.arrayBuffer() as any); expect(wb.getWorksheet("WorkEntry")!.rowCount).toBe(2);
    const s = await f.as("supervisor", "web"); const sd = await ok(s("GET", "/api/dashboard")); expect(Object.keys(sd)).not.toContain("week");
    expect((await reconcile()).filter((r) => r.factoryId === f.id)).toEqual([]);
  });
});
