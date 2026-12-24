/** আসল APK, Android emulator-এ: login-এ ফেরা, Keystore, encrypted SQLite, অফলাইন জমা, sync, আবার খোলা।
 *  আগে লাগে: PostgreSQL, চালু emulator, API_URL=http://localhost:4100 দিয়ে বানানো debug APK। চালান: node --import tsx e2e/native.ts <apk> */
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { connect, createServer, type Socket } from "node:net";
import { _android, expect, type AndroidDevice, type AndroidWebView, type Page } from "@playwright/test";
import { btn, owner, setup, WEB } from "./kit.ts";
const PKG = "app.karkhana.mojuri.test", adb = (...a: string[]) => execFileSync("adb", a, { encoding: "utf8" });
const server = spawn("node", ["--import", "tsx", "e2e/server.ts"], { stdio: "inherit" });
const step = (s: string) => console.log("✓ " + s);
const within = (file: string) => adb("shell", "run-as", PKG, "sh", "-c", `'${file}'`);
let device: AndroidDevice, view: AndroidWebView;
// ফোনের "নেট": শুধু adb reverse সরালে আগে থেকে খোলা সংযোগ দিয়ে তথ্য চলে যায়, তাই মাঝখানের এই দরজা সব সংযোগসহ বন্ধ হয়
let netOn = true; const socks = new Set<Socket>();
const net = createServer((c) => { if (!netOn) return void c.destroy(); const s = connect(4100, "localhost"); for (const [x, y] of [[c, s], [s, c]] as const) { socks.add(x); x.on("error", () => y.destroy()); x.on("close", () => { socks.delete(x); y.destroy(); }); } c.pipe(s).pipe(c); }).listen(4101);
const wire = (on: boolean) => { netOn = on; if (!on) for (const s of socks) s.destroy(); };
const start = async (): Promise<Page> => { adb("shell", "am", "start", "-n", `${PKG}/app.karkhana.mojuri.MainActivity`); view = await device.webView({ pkg: PKG }, { timeout: 60_000 }); const p = await view.page(); p.setDefaultTimeout(30_000); p.on("console", (m) => { if (m.type() === "error") console.log("  পাতার ত্রুটি:", m.text().slice(0, 300), m.location().url); }); p.on("pageerror", (e) => console.log("  পাতার ত্রুটি:", e.message.slice(0, 300))); return p; };
const plugin = (p: Page, name: string, method: string, arg: object = {}) => p.evaluate(([n, m, a]) => (window as any).Capacitor.nativePromise(n, m, a).then((v: any) => ({ v }), (e: any) => ({ e: e.code ?? e.message })), [name, method, arg] as const);
try {
  for (let i = 0; ; i++) { if (await fetch(`${WEB}/healthz`).then((r) => r.ok, () => false)) break; if (i > 60) throw new Error("সার্ভার চালু হয়নি"); await new Promise((ok) => setTimeout(ok, 1000)); }
  device = (await _android.devices())[0]!; console.log(`${device.model()}, Android ${adb("shell", "getprop", "ro.build.version.release").trim()}`);
  adb("install", "-r", process.argv[2]!); adb("reverse", "tcp:4100", "tcp:4101");
  let p = await start(); await expect(p.getByRole("heading", { name: "কে কত কাজ করল, কত মজুরি পাবে" })).toBeVisible({ timeout: 60_000 }); step("অ্যাপ খোলে, WebView " + (await p.evaluate(() => /Chrome\/([\d.]+)/.exec(navigator.userAgent)?.[1])));

  const verifier = randomBytes(48).toString("base64url"), o = await owner("mobile", createHash("sha256").update(verifier).digest("base64url"));
  expect(await plugin(p, "SecureStore", "set", { key: "verifier", value: verifier })).not.toHaveProperty("e"); expect(await plugin(p, "SecureStore", "get", { key: "verifier" })).toEqual({ v: { value: verifier } });
  adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", `karkhana://auth?code=${o.code}`, PKG);
  await setup(p, 60_000); step("karkhana:// লিংকে ফিরে মালিক ঢোকে, সেটআপ শেষ হয়");
  const kept = await plugin(p, "CapacitorSQLite", "query", { database: "karkhana", readonly: false, statement: "SELECT k FROM kv", values: [] }); console.log("  ফোনের database:", JSON.stringify(kept)); expect(JSON.stringify(kept)).toContain('"me"');
  await btn(p, "সেটআপ শেষ").click(); await expect(p.getByText("আজকের ভালো পিস")).toBeVisible({ timeout: 60_000 });

  const token = ((await plugin(p, "SecureStore", "get", { key: "token" })) as any).v.value as string; expect(token.length).toBeGreaterThan(20);
  expect(within("cat shared_prefs/secure.xml")).not.toContain(token); step("token ফোনের ফাইলে পড়া যায় না");
  const db = within("ls databases").split(/\s+/).find((f) => /^karkhana.*\.db$/.test(f)); expect(db).toBeTruthy();
  expect(within(`head -c 15 databases/${db}`)).not.toContain("SQLite format"); step("ফোনের database encrypted");

  const go = (to: string) => p.evaluate((d) => window.dispatchEvent(new CustomEvent("go", { detail: d })), to);
  await go("/work/new"); await p.getByText("শ্রমিক বা দল বাছুন").waitFor();
  wire(false);
  await p.getByText("শ্রমিক বা দল বাছুন").click(); await btn(p, /রহিমা/).click(); await p.getByText("পণ্য ও ধাপ বাছুন").click(); await btn(p, "পোলো শার্ট").click(); await btn(p, "কাটিং").click();
  for (const k of ["৫", "০"]) await btn(p, k).click(); await btn(p, "জমা দিন").click();
  await expect(p.getByText(/টি এন্ট্রি পাঠানো বাকি/)).toBeVisible({ timeout: 30_000 }); step("নেট ছাড়া জমা দেওয়া যায়");
  const gone = new Promise<void>((ok, no) => { view.on("close", () => ok()); setTimeout(() => no(new Error("অ্যাপ বন্ধ হয়নি")), 30_000).unref(); }); adb("shell", "am", "force-stop", PKG); await gone; p = await start();
  await expect(p.getByText(/টি এন্ট্রি পাঠানো বাকি/)).toBeVisible({ timeout: 60_000 }); step("অ্যাপ বন্ধ করে নেট ছাড়া খুললেও এন্ট্রি ও login থাকে");
  wire(true); await btn(p, "এখন পাঠান").click(); await expect(p.getByText(/টি এন্ট্রি পাঠানো বাকি/)).toHaveCount(0, { timeout: 60_000 });
  const total = await p.evaluate(async (t) => { const r = await fetch("http://localhost:4100/api/me", { headers: { Authorization: "Bearer " + t } }); return r.status; }, token); expect(total).toBe(200); step("নেট এলে জমা যায়");

  expect(await plugin(p, "BiometricLock", "verify", { reason: "x" })).toEqual({ v: { ok: false, why: "none" } }); step("ফোনে লক না থাকলে অ্যাপ সেটি বলে");
  adb("shell", "pm", "grant", PKG, "android.permission.BLUETOOTH_CONNECT"); const bt = (await plugin(p, "ThermalPrinter", "list")) as any; expect(bt.v?.devices ?? bt.e).toBeTruthy(); step("প্রিন্টারের তালিকা চাওয়া যায়: " + JSON.stringify(bt));
  const file = await plugin(p, "Filesystem", "writeFile", { path: "t.pdf", data: "JVBERg==", directory: "CACHE" }) as any; expect(file.v.uri).toContain("file://"); step("PDF ফোনে রাখা যায়");
  console.log("ফোনের সব পরীক্ষা পাস");
} catch (e) { console.error(e); try { console.error(adb("logcat", "-d", "-t", "120", "*:W").slice(-6000)); } catch { /* emulator নেই */ } process.exitCode = 1; }
finally { net.close(); server.kill(); setTimeout(() => process.exit(), 1500); }
