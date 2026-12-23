// Local বা নতুন সার্ভারের PostgreSQL-এ role ও database বানায়, তারপর migration চালায়।
// PGADMIN_URL: superuser সংযোগ (একবার লাগে)। TEST_DB=1 দিলে karkhana_test নতুন করে বানায়।
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const pg = createRequire(new URL("../packages/db/package.json", import.meta.url))("pg");
const db = process.env.DB_NAME ?? (process.env.TEST_DB ? "karkhana_test" : "karkhana");
const admin = process.env.PGADMIN_URL ?? "postgresql://postgres:postgres@localhost:5432/postgres";
const pass = (k) => process.env[k] ?? { DB_OWNER_PASSWORD: "karkhana_owner", DB_APP_PASSWORD: "karkhana_app", DB_PLATFORM_PASSWORD: "karkhana_platform" }[k];
const c = new pg.Client({ connectionString: admin });
await c.connect();
const lit = (s) => "'" + s.replaceAll("'", "''") + "'";
for (const [role, key] of [["karkhana_owner", "DB_OWNER_PASSWORD"], ["karkhana_app", "DB_APP_PASSWORD"], ["karkhana_platform", "DB_PLATFORM_PASSWORD"]]) {
  const has = (await c.query("select 1 from pg_roles where rolname = $1", [role])).rowCount;
  await c.query(`${has ? "ALTER" : "CREATE"} ROLE ${role} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE ${role === "karkhana_owner" ? "CREATEDB" : "NOCREATEDB"} PASSWORD ${lit(pass(key))}`);
}
if (process.env.TEST_DB) await c.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`);
if (!(await c.query("select 1 from pg_database where datname = $1", [db])).rowCount) await c.query(`CREATE DATABASE ${db} OWNER karkhana_owner`);
await c.end();
const u = new URL(admin);
const url = `postgresql://karkhana_owner:${encodeURIComponent(pass("DB_OWNER_PASSWORD"))}@${u.host}/${db}`;
execFileSync("npx", ["prisma", "migrate", "deploy"], { cwd: new URL("../packages/db", import.meta.url), stdio: "inherit", env: { ...process.env, DATABASE_OWNER_URL: url } });
console.log(`database ${db} তৈরি`);
