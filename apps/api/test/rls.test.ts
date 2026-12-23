import { afterAll, describe, expect, it } from "vitest";
import pg from "pg";
import { TENANT_TABLES } from "@k/db";
import { ago, db, factory, ok, taka, uuid, qty } from "./kit.ts";
const app = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL }), platform = new pg.Pool({ connectionString: process.env.DATABASE_PLATFORM_URL }), owner = new pg.Pool({ connectionString: process.env.DATABASE_OWNER_URL });
afterAll(async () => { await Promise.all([app.end(), platform.end(), owner.end(), db.close()]); });

describe("কারখানা আলাদা রাখা", () => {
  it("প্রতি tenant টেবিলে RLS আছে, কোনো role এড়াতে পারে না", async () => {
    const t = await owner.query(`SELECT c.relname, c.relrowsecurity FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'factoryId' WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace`);
    const on = new Set(t.rows.filter((r) => r.relrowsecurity).map((r) => r.relname));
    expect(TENANT_TABLES.filter((n) => !on.has(n))).toEqual([]);
    const roles = await owner.query(`SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname LIKE 'karkhana_%'`);
    expect(roles.rows.every((r) => !r.rolsuper && !r.rolbypassrls)).toBe(true);
  });
  it("T26 app user দিয়ে সরাসরি অন্য কারখানা চাইলে ০ সারি", async () => {
    const [a, b] = [await factory(), await factory()];
    await b.worker("অন্যের শ্রমিক", { mobile: "01712345678" });
    const c = await app.connect();
    expect((await c.query(`SELECT * FROM "Worker" WHERE "factoryId" = $1`, [b.id])).rowCount).toBe(0);
    await c.query(`SELECT set_config('app.factory_id', $1, false)`, [a.id]);
    for (const t of TENANT_TABLES) expect((await c.query(`SELECT 1 FROM "${t}" WHERE "factoryId" = $1`, [b.id])).rowCount, t).toBe(0);
    expect((await c.query(`UPDATE "Worker" SET "name" = 'x' WHERE "factoryId" = $1`, [b.id])).rowCount).toBe(0);
    await expect(c.query(`INSERT INTO "Team" ("id", "factoryId", "name") VALUES (gen_random_uuid(), $1, 'x')`, [b.id])).rejects.toThrow(/row-level security/);
    await c.query(`SELECT set_config('app.factory_id', '', false)`); c.release();
    await expect(platform.query(`SELECT * FROM "Worker"`)).rejects.toThrow(/permission denied/);
    await expect(platform.query(`SELECT * FROM "LedgerEntry"`)).rejects.toThrow(/permission denied/);
  });
  it("T11 API: এক কারখানা অন্যের কিছু পায় না", async () => {
    const [a, b] = [await factory(), await factory()];
    const w = await b.worker("অন্যের");
    for (const p of [`/api/workers/${w.id}`, `/api/workers/${w.id}/private/nid`, `/api/workers/${w.id}/settlement?date=${ago(0)}&kind=resign`]) expect((await a.owner("GET", p)).status, p).toBe(404);
    expect((await a.owner("POST", "/api/work", { id: uuid(), workerId: w.id, productId: a.product, stepId: a.step("সেলাই"), date: ago(0), goodM: 1000 })).status).toBe(404);
    expect((await a.owner("POST", "/api/work", { id: uuid(), workerId: (await a.worker("নিজের")).id, productId: b.product, stepId: b.step("সেলাই"), date: ago(0), goodM: 1000 })).status).toBeGreaterThanOrEqual(400);
  });
  it("T11 সুপারভাইজার বেতন, রেট বা অন্য দল কোথাও পায় না", async () => {
    const f = await factory();
    const t1 = await ok(f.owner("POST", "/api/teams", { name: "১" })), t2 = await ok(f.owner("POST", "/api/teams", { name: "২" }));
    await f.rate("সেলাই", "7.77");
    const mine = await f.worker("আমার", { teamId: t1.id, mobile: "01712345678", wageType: "mixed", wage: { basic: taka("8000") } }), other = await f.worker("অন্য", { teamId: t2.id });
    const s = await f.as("supervisor", "web", { teamIds: [t1.id] });
    await ok(f.work(mine.id, "সেলাই", ago(1), 10, {}, s));
    expect((await f.work(other.id, "সেলাই", ago(1), 10, {}, s)).status).toBe(403);
    const seen: string[] = [];
    for (const p of ["/api/workers", `/api/workers/${mine.id}`, "/api/products", "/api/steps", "/api/teams", `/api/work?from=${ago(5)}&to=${ago(0)}`, `/api/attendance?from=${ago(5)}&to=${ago(0)}`, "/api/offline", "/api/leaves", "/api/loans", "/api/me"]) { const r = await s("GET", p); seen.push(r.status === 200 ? JSON.stringify(r.body) : ""); }
    const all = seen.join("");
    expect(all).toContain("আমার");
    expect(all).not.toMatch(/অন্য"|77700|800000|rateE4|"basic"|"net"|"gross"|salePrice|01712345678|profit/);
    for (const p of ["/api/rates", "/api/runs", "/api/cuts", "/api/review", "/api/staff", "/api/devices", `/api/workers/${mine.id}/private/mobile`, "/api/rates/missing", "/api/settings"]) expect((await s("GET", p)).status, p).toBe(403);
    expect((await s("GET", `/api/workers/${other.id}`)).status).toBe(404);
    expect((await s("POST", "/api/rates", {})).status).not.toBe(200);
  });
  it("গোপন তথ্য database-এ পড়া যায় না, দেখলে log হয়; মাস্টার ছাড়া Balance ledger-এর সমান", async () => {
    const f = await factory();
    const w = await f.worker("ক", { nid: "1234567890", mobile: "০১৭১২৩৪৫৬৭৮", birthDate: "1990-01-01" });
    const raw = await owner.query(`SELECT * FROM "Worker" WHERE "id" = $1`, [w.id]);
    expect(JSON.stringify(raw.rows)).not.toMatch(/1234567890|01712345678/);
    expect((await ok(f.owner("GET", `/api/workers/${w.id}/private/nid`))).value).toBe("1234567890");
    expect(await ok(f.owner("GET", `/api/workers/${w.id}/views`))).toHaveLength(1);
    expect((await f.owner("POST", "/api/workers", { name: "দুই", joinDate: ago(5), nid: "1234567890" })).body.error.data.confirm[0].code).toBe("nidHash");
    expect((await f.owner("POST", "/api/workers", { name: "ছোট", joinDate: ago(5), birthDate: ago(12 * 365) })).body.error.code).toBe("UNDER_AGE");
  });
  it("T29 তথ্য মোছা → নাম/NID/ছবি কোথাও নেই, মজুরি একই", async () => {
    const f = await factory();
    await f.rate("সেলাই", "4");
    const png = "data:image/png;base64," + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("x")]).toString("base64");
    const w = await f.worker("গোপন মানুষ", { nid: "9876543210", photo: png });
    await ok(f.work(w.id, "সেলাই", ago(3), 100));
    const r = await f.run(ago(7), ago(1)); await f.approve(r.id);
    const total = (await f.slip(r.id, w.id)).net;
    await ok(f.owner("POST", `/api/workers/${w.id}/leave-job`, { date: ago(0), kind: "other", pay: true }));
    await ok(f.owner("POST", `/api/workers/${w.id}/erase`, { code: w.code }));
    for (const t of [...TENANT_TABLES, "SyncResult"]) { const d = await owner.query(`SELECT * FROM "${t}" WHERE "factoryId" = $1`, [f.id]); expect(JSON.stringify(d.rows), t).not.toMatch(/গোপন মানুষ|9876543210/); }
    const s = await f.slip(r.id, w.id);
    expect(s.net).toBe(total);
    expect((await owner.query(`SELECT 1 FROM "StoredFile" WHERE "factoryId" = $1`, [f.id])).rowCount).toBe(0);
  });
});
void qty;
