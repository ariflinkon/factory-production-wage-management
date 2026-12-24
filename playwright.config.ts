import { defineConfig } from "@playwright/test";
/** আসল ব্রাউজারে আসল API ও PostgreSQL-এর বিপরীতে। GeckoX-এর জায়গায় চুক্তি মেনে চলা ছোট নকল। */
export default defineConfig({
  testDir: "./e2e", timeout: 90_000, workers: 2, fullyParallel: false, reporter: process.env.REPORT ? [["list"], ["json", { outputFile: "/tmp/karkhana-e2e.json" }]] : [["list"]], outputDir: "/tmp/karkhana-e2e",
  use: { baseURL: "http://localhost:4100", viewport: { width: 1280, height: 850 }, locale: "bn-BD", timezoneId: "Asia/Dhaka", actionTimeout: 12_000, screenshot: process.env.REPORT ? "on" : "off" },
  webServer: { command: "node --import tsx e2e/server.ts", url: "http://localhost:3000/welcome", timeout: 60_000, reuseExistingServer: false },
});
