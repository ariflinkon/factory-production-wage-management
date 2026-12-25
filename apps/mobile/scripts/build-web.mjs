/** ওয়েবের একই code অ্যাপের জন্য build করে www-তে বসায়।
 *  API_URL দিলে ঠিকানা বাঁধা থাকে; না দিলে পরীক্ষার অ্যাপ প্রথমবার ঠিকানা চায়। প্রকাশের build-এ (RELEASE=1) ঠিকানা না থাকলে থামে। */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
const here = resolve(import.meta.dirname, ".."), web = resolve(here, "../web"), dist = ".next-mobile";
const url = (process.env.API_URL ?? "").replace(/\/$/, "");
if (process.env.RELEASE === "1" && !/^https:\/\//.test(url)) throw new Error("প্রকাশের build-এ API_URL লাগবে, https দিয়ে শুরু");
// নাম, রং ও আইকন অ্যাডমিনের ব্র্যান্ড থেকে। নিজের কম্পিউটারের server (http) দিয়ে পরীক্ষার build-এ লাগে না।
if (url.startsWith("https://")) await (await import("./brand.mjs")).default(url);
const version = process.env.APP_VERSION ?? JSON.parse(readFileSync(resolve(here, "package.json"), "utf8")).version;
// Firebase-এর ফাইল না থাকলে অ্যাপ notification চাইবে না
const push = existsSync(resolve(here, "android/app/google-services.json")) ? "1" : "0";
rmSync(resolve(web, dist), { recursive: true, force: true });
execFileSync("pnpm", ["exec", "next", "build"], { cwd: web, stdio: "inherit", env: { ...process.env, NEXT_DIST: dist, NEXT_PUBLIC_CLIENT: "app", NEXT_PUBLIC_API_URL: url, NEXT_PUBLIC_VERSION: version, NEXT_PUBLIC_PUSH: push } });
rmSync(resolve(here, "www"), { recursive: true, force: true });
cpSync(resolve(web, dist), resolve(here, "www"), { recursive: true, filter: (p) => !/\/(cache|admin|admin\.(html|txt)|about|about\.(html|txt))$/.test(p) });
cpSync(resolve(here, "update-phone.html"), resolve(here, "www/update-phone.html"));
console.log(`www তৈরি: ${url || "ঠিকানা অ্যাপে দেওয়া হবে"}, notification ${push === "1" ? "চালু" : "বন্ধ"}`);
