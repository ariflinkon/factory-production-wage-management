// শেষ migration ফেরায়: সেই ফোল্ডারের down.sql চালিয়ে migration-এর খাতা থেকে নামটি তোলে। আগে backup নিন।
// ব্যবহার: DATABASE_OWNER_URL=... node scripts/migrate-down.mjs 0007_units_tv
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
const pg = createRequire(new URL("../packages/db/package.json", import.meta.url))("pg"), name = process.argv[2] ?? "";
if (!/^\d{4}_\w+$/.test(name) || !process.env.DATABASE_OWNER_URL) { console.error("migration-এর নাম ও DATABASE_OWNER_URL দিন"); process.exit(2); }
const sql = await readFile(new URL(`../packages/db/prisma/migrations/${name}/down.sql`, import.meta.url), "utf8").catch(() => { console.error(`${name}-এর down.sql নেই; backup থেকে ফেরাতে হবে (docs/BACKUP.md)`); process.exit(1); });
const c = new pg.Client({ connectionString: process.env.DATABASE_OWNER_URL }); await c.connect();
try {
  const last = (await c.query(`SELECT migration_name AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name DESC LIMIT 1`)).rows[0]?.n;
  if (last !== name) throw new Error(`শেষ migration ${last}; আগে সেটি ফেরাতে হবে`);
  await c.query("BEGIN"); await c.query(sql); await c.query(`DELETE FROM _prisma_migrations WHERE migration_name = $1`, [name]); await c.query("COMMIT");
  console.log(`${name} ফেরানো হয়েছে`);
} catch (e) { await c.query("ROLLBACK").catch(() => undefined); console.error(e.message); process.exitCode = 1; } finally { await c.end(); }
