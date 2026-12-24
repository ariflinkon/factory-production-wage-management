import { createHash, randomBytes } from "node:crypto";
import { expect, type Page } from "@playwright/test";
export const WEB = "http://localhost:4100", APP = "http://localhost:3000", HUB = "http://localhost:4998";
export interface Owner { id: number; factoryId: string; code: string | null }
export const owner = async (pack = "both", challenge = ""): Promise<Owner> => (await fetch(`${APP}/__owner?pack=${pack}${challenge ? `&challenge=${challenge}` : ""}`)).json();
/** ওয়েব: আসল পথেই, GeckoX হয়ে ফেরা */
export async function webIn(page: Page, id: number, area = "") { await page.goto(`${HUB}/?user=${id}`); await page.goto(`${WEB}/login${area && `?area=${area}`}`); await page.waitForURL(`${WEB}/${area}`); }
/** অ্যাপ: system browser থেকে ফেরা code ও PKCE verifier দিয়ে token। ফোনে এটি karkhana:// লিংকে ফেরে। */
export async function appIn(page: Page, pack = "mobile"): Promise<Owner> {
  const verifier = randomBytes(48).toString("base64url"), o = await owner(pack, createHash("sha256").update(verifier).digest("base64url"));
  const r = await (await fetch(`${WEB}/api/auth/app/exchange`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: o.code, verifier, device: "টেস্ট ফোন" }) })).json();
  await page.goto(`${APP}/privacy`);
  await page.evaluate(([t, d]) => { localStorage.setItem("k.token", t!); localStorage.setItem("k.device", d!); }, [r.token, r.device]);
  await page.goto(`${APP}/`);
  return o;
}
export const btn = (p: Page, name: string | RegExp) => p.getByRole("button", { name, exact: typeof name === "string" });
export const day = (back: number) => new Date(Date.now() + 6 * 3_600_000 - back * 86_400_000).toISOString().slice(0, 10);
/** সেটআপ: ধরন → ৩ শ্রমিক → রেট → কাজ → স্লিপ */
export async function setup(p: Page, timeout = 5000) {
  await expect(p.getByRole("heading", { name: "আপনার কারখানায় কী তৈরি হয়?" })).toBeVisible({ timeout });
  await btn(p, "সেলাই / সাব-কন্ট্রাক্ট").click(); await btn(p, "এগিয়ে যান").click();
  for (const [i, n] of ["করিম", "রহিমা", "সুমন"].entries()) await p.getByLabel(`শ্রমিক ${"১২৩"[i]}`).fill(n);
  await btn(p, "এগিয়ে যান").click();
  await p.getByLabel(/কত টাকা/).fill("৪.২০"); await btn(p, "এগিয়ে যান").click();
  await p.getByLabel(/^ক.{1,2} পিস/).fill("100"); await btn(p, "জমা দিন").click();
  await btn(p, "হিসাব করে স্লিপ দেখুন").click(); await expect(p.getByText("৪২০.০০").first()).toBeVisible({ timeout });
}
