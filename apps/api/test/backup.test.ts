import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ago, db, factory, ok, taka, today, uuid, type Factory } from "./kit.ts";
const root = new URL("../../..", import.meta.url).pathname, at = "localhost:5432", owner = (name: string) => `postgresql://karkhana_owner:karkhana_owner@${at}/${name}`;
const box = mkdtempSync(join(tmpdir(), "k-backup-test-")), fresh = "karkhana_restored", store = join(box, "storage"), log = join(box, "erased.jsonl");
const env = { ...process.env, DATABASE_OWNER_URL: owner("karkhana_test"), BACKUP_KEY: Buffer.alloc(32, 7).toString("base64"), BACKUP_DIR: join(box, "out"), BACKUP_REMOTE: "", ERASED_LOG: log };
const tool = (args: string[], over: object = {}) => execFileSync("node", ["scripts/backup.mjs", ...args], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...env, ...over } as any });
const sql = (name: string, q: string) => execFileSync("psql", [owner(name), "-Atc", q], { encoding: "utf8" }).trim();
const reset = () => { sql("karkhana_test", `DROP DATABASE IF EXISTS ${fresh} WITH (FORCE)`); sql("karkhana_test", `CREATE DATABASE ${fresh}`); };
const PNG = "data:image/png;base64," + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]).toString("base64");
let f: Factory, rahima: any, karim: any, file = "";
beforeAll(async () => {
  f = await factory(); rahima = await f.worker("রহিমা বেগম", { mobile: "01711111111", photo: PNG }); karim = await f.worker("করিম মিয়া", { mobile: "01722222222" });
  await f.rate("সেলাই", "4.20");
  await ok(f.work(rahima.id, "সেলাই", ago(3), 115)); await ok(f.work(karim.id, "সেলাই", ago(2), 37));
  await ok(f.owner("POST", "/api/loans", { id: uuid(), workerId: rahima.id, amount: taka(1000), instalment: taka(500), date: ago(1), confirm: true }));
  const r = await f.run(ago(6), today); await f.approve(r.id);
  file = JSON.parse(tool(["run"])).file;
});
afterAll(async () => { sql("karkhana_test", `DROP DATABASE IF EXISTS ${fresh} WITH (FORCE)`); await db.close(); });
const SUMS = `SELECT "factoryId", "book", "subjectId", sum("amount"), count(*) FROM "LedgerEntry" GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`;
describe("backup ও ফেরানো", () => {
  it("২৮. খালি database-এ ফেরালে সব ledger-এর যোগফল হুবহু", () => {
    const before = sql("karkhana_test", SUMS); expect(before.split("\n").length).toBeGreaterThan(2);
    reset(); const r = JSON.parse(tool(["restore", file], { DATABASE_OWNER_URL: owner(fresh), STORAGE_DIR: store }).split("\n")[0]!);
    expect(r.workers).toBeGreaterThanOrEqual(2);
    // অন্য টেস্ট একই database-এ চলে, তাই তুলনা এই কারখানার
    const mine = (s: string) => s.split("\n").filter((l) => l.startsWith(f.id)).join("\n");
    expect(mine(sql(fresh, SUMS))).toBe(mine(before)); expect(mine(before)).not.toBe("");
    const pic = readdirSync(join(store, f.id)); expect(pic.length).toBe(1); expect(readFileSync(join(store, f.id, pic[0]!)).equals(readFileSync(join(process.env.STORAGE_DIR!, f.id, pic[0]!)))).toBe(true);
    // app-এর user ফেরানো database-এও অন্য কারখানা দেখে না
    expect(execFileSync("psql", [`postgresql://karkhana_app:karkhana_app@${at}/${fresh}`, "-Atc", `SELECT count(*) FROM "Worker"`], { encoding: "utf8" }).trim()).toBe("0");
  });
  it("backup-এ নাম বা মোবাইল পড়া যায় না, ভুল চাবি বা বদলানো ফাইল খোলে না", () => {
    const b = readFileSync(file); expect(b.includes(Buffer.from("রহিমা"))).toBe(false); expect(b.includes(Buffer.from("PGDMP"))).toBe(false);
    reset(); const to = { DATABASE_OWNER_URL: owner(fresh), STORAGE_DIR: join(box, "s2") };
    expect(() => tool(["restore", file], { ...to, BACKUP_KEY: Buffer.alloc(32, 8).toString("base64") })).toThrow(/BACKUP_KEY/);
    b[b.length >> 1]! ^= 1; const hurt = join(box, "hurt.bak"); writeFileSync(hurt, b);
    expect(() => tool(["restore", hurt], to)).toThrow(/BACKUP_KEY/);
    expect(sql(fresh, `SELECT count(*) FROM pg_class WHERE relname = 'Worker'`)).toBe("0");
  });
  it("চলমান database-এর ওপর ফেরায় না", () => { expect(() => tool(["restore", file], { STORAGE_DIR: join(box, "s3") })).toThrow(/খালি নয়/); });
  it("মাসিক পরীক্ষা মেলে, সাময়িক database রেখে যায় না, পুরোনো ফাইল মোছে", () => {
    execFileSync("touch", ["-d", "40 days ago", join(box, "out", "karkhana-2020-01-01-00-00-00.bak")]);
    tool(["run"]); expect(readdirSync(join(box, "out")).some((x) => x.includes("2020"))).toBe(false);
    expect(JSON.parse(tool(["check"])).ledgers).toBeGreaterThan(0);
    expect(sql("karkhana_test", `SELECT count(*) FROM pg_database WHERE datname LIKE 'karkhana_check_%'`)).toBe("0");
  });
  it("backup-এর পরে মোছা শ্রমিক ফেরানোর পর আবার মোছে, টাকা একই থাকে", () => {
    reset(); const to = { DATABASE_OWNER_URL: owner(fresh), STORAGE_DIR: join(box, "s4") }; tool(["restore", file], to);
    const sums = sql(fresh, SUMS), seen = () => sql(fresh, `SELECT count(*) FROM "Worker" WHERE "id" = '${karim.id}' AND "name" LIKE '%করিম%' AND "mobileEnc" IS NOT NULL`);
    expect(seen()).toBe("1");
    writeFileSync(log, JSON.stringify({ factoryId: f.id, workerId: karim.id }) + "\n");
    execFileSync("node", ["--import", "tsx", "src/cli.ts", "erase-again"], { cwd: join(root, "apps/api"), stdio: "pipe", env: { ...env, ...to, DATABASE_APP_URL: `postgresql://karkhana_app:karkhana_app@${at}/${fresh}`, DATABASE_PLATFORM_URL: `postgresql://karkhana_platform:karkhana_platform@${at}/${fresh}` } as any });
    expect(seen()).toBe("0"); expect(sql(fresh, SUMS)).toBe(sums);
  });
  it("শেষ migration ফেরানো যায়, আবার বসানোও যায়", () => {
    const url = { ...process.env, DATABASE_OWNER_URL: owner(fresh) }, q = `SELECT count(*) FROM pg_class WHERE relname = 'Transfer'`;
    execFileSync("node", ["scripts/migrate-down.mjs", "0007_units_tv"], { cwd: root, stdio: "pipe", env: url }); expect(sql(fresh, q)).toBe("0");
    execFileSync("npx", ["prisma", "migrate", "deploy"], { cwd: join(root, "packages/db"), stdio: "pipe", env: url }); expect(sql(fresh, q)).toBe("1");
  });
});
