/** Encrypted backup, যাচাই ও ফেরানো। কোনো service নয়, cron থেকে চলে। বিস্তারিত: docs/BACKUP.md
 *   node scripts/backup.mjs run                 প্রতিদিন: database + ফাইল → একটি encrypted ফাইল, আলাদা জায়গায় কপি, ৩০ দিনের পুরোনো মোছা
 *   node scripts/backup.mjs check [ফাইল]         প্রতি মাসে: সাময়িক database-এ ফিরিয়ে সব টাকার যোগফল মেলায়, তারপর সেটি মোছে
 *   node scripts/backup.mjs restore <ফাইল>       খালি database (DATABASE_OWNER_URL) ও STORAGE_DIR-এ ফেরায়
 *  env: DATABASE_OWNER_URL, BACKUP_KEY (৩২ বাইট base64), BACKUP_DIR, STORAGE_DIR, ERASED_LOG, BACKUP_REMOTE (rclone-এর ঠিকানা, যেমন r2:karkhana) */
import { execFileSync, spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, cp, mkdir, mkdtemp, open, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
const pg = createRequire(new URL("../packages/db/package.json", import.meta.url))("pg");
const env = process.env, MAGIC = Buffer.from("KRKH1"), KEEP_DAYS = 30;
const need = (k) => { if (!env[k]) throw new Error(`${k} সেট করা নেই`); return env[k]; };
const key = () => { const k = Buffer.from(need("BACKUP_KEY"), "base64"); if (k.length !== 32) throw new Error("BACKUP_KEY ৩২ বাইটের base64 হতে হবে (openssl rand -base64 32)"); return k; };
const dir = () => resolve(env.BACKUP_DIR ?? "./backups"), storage = () => resolve(env.STORAGE_DIR ?? "./storage"), erased = () => resolve(env.ERASED_LOG ?? "./erased.jsonl");
const exists = (p) => stat(p).then(() => true, () => false);
/** password command line-এ যায় না, তাই process তালিকায় দেখা যায় না */
function pgEnv(url) { const u = new URL(url); return { args: ["-h", u.hostname, "-p", u.port || "5432", "-U", decodeURIComponent(u.username)], name: u.pathname.slice(1), env: { ...env, PGPASSWORD: decodeURIComponent(u.password), ...(u.searchParams.get("sslmode") ? { PGSSLMODE: u.searchParams.get("sslmode") } : {}) } }; }
const sh = (cmd, args, opt = {}) => new Promise((ok, no) => { const p = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"], ...opt }); let err = ""; p.stderr.on("data", (d) => { err = (err + d).slice(-2000); }); p.on("error", no); p.on("close", (c) => (c ? no(new Error(`${cmd} ব্যর্থ (${c}): ${err}`)) : ok())); });
/** server-এর সমান version-এর pg_dump/pg_restore লাগে; নতুনটির dump পুরোনো server-এ ফেরে না, আর তা ধরা পড়ে বিপদের দিনে। তাই backup-এর সময়ই থামে। */
async function pgTool(url, name) {
  const major = Math.floor(await withDb(url, async (c) => Number((await c.query("SHOW server_version_num")).rows[0].server_version_num)) / 10000), own = `/usr/lib/postgresql/${major}/bin/${name}`;
  if (await exists(own)) return own;
  const found = Number(/ (\d+)/.exec(execFileSync(name, ["--version"], { encoding: "utf8" }))?.[1]);
  if (found !== major) throw new Error(`database PostgreSQL ${major}, কিন্তু ${name} ${found}। postgresql-client-${major} বসান।`);
  return name;
}
async function withDb(url, fn) { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return await fn(c); } finally { await c.end(); } }

/** যা মিললে বলা যায় হিসাব হুবহু ফিরেছে: প্রতিটি খাতার যোগফল, প্রতি মানুষের ব্যালান্সের ছাপ, আর সব টেবিলের সারি */
async function fingerprint(c) {
  const ledger = (await c.query(`SELECT "factoryId"::text AS f, "book" AS b, sum("amount")::text AS s, count(*)::int AS n FROM "LedgerEntry" GROUP BY 1, 2 ORDER BY 1, 2`)).rows;
  const people = (await c.query(`SELECT md5(coalesce(string_agg(x, '|' ORDER BY x), '')) AS m FROM (SELECT concat_ws(',', "factoryId", "book", "subjectId", sum("amount")) AS x FROM "LedgerEntry" GROUP BY "factoryId", "book", "subjectId") q`)).rows[0].m;
  const rows = {};
  for (const { t } of (await c.query(`SELECT relname AS t FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace ORDER BY 1`)).rows) rows[t] = (await c.query(`SELECT count(*)::int AS n FROM "${t}"`)).rows[0].n;
  return { ledger, people, rows };
}
function differences(a, b) {
  const out = [], L = (x) => new Map(x.ledger.map((r) => [r.f + " " + r.b, r.s + "/" + r.n])), la = L(a), lb = L(b);
  for (const k of new Set([...la.keys(), ...lb.keys()])) if (la.get(k) !== lb.get(k)) out.push(`খাতা ${k}: ছিল ${la.get(k) ?? "নেই"}, এলো ${lb.get(k) ?? "নেই"}`);
  if (a.people !== b.people) out.push("কারও ব্যালান্স মেলেনি");
  for (const k of new Set([...Object.keys(a.rows), ...Object.keys(b.rows)])) if (a.rows[k] !== b.rows[k]) out.push(`টেবিল ${k}: ছিল ${a.rows[k]}, এলো ${b.rows[k]}`);
  return out;
}

async function seal(from, to) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key(), iv), w = createWriteStream(to, { mode: 0o600 });
  w.write(Buffer.concat([MAGIC, iv]));
  await pipeline(createReadStream(from), c, w, { end: false });
  await new Promise((ok, no) => w.end(c.getAuthTag(), (e) => (e ? no(e) : ok())));
}
async function unseal(from, to) {
  const { size } = await stat(from), f = await open(from), head = Buffer.alloc(17), tag = Buffer.alloc(16);
  try { await f.read(head, 0, 17, 0); await f.read(tag, 0, 16, size - 16); } finally { await f.close(); }
  if (size < 33 || !head.subarray(0, 5).equals(MAGIC)) throw new Error("এটি এই সফটওয়্যারের backup ফাইল নয়");
  const d = createDecipheriv("aes-256-gcm", key(), head.subarray(5)); d.setAuthTag(tag);
  try { await pipeline(createReadStream(from, { start: 17, end: size - 17 }), d, createWriteStream(to, { mode: 0o600 })); }
  catch { await rm(to, { force: true }); throw new Error("ফাইলটি খোলা গেল না: BACKUP_KEY ভুল, অথবা ফাইল নষ্ট বা বদলানো"); }
}
const note = (url, k, v) => withDb(url, (c) => c.query(`INSERT INTO "PlatformSetting" ("id", "key", "value", "updatedBy") VALUES (gen_random_uuid(), $1, $2, 'backup') ON CONFLICT ("key") DO UPDATE SET "value" = $2`, [k, JSON.stringify(v)]));

export async function run() {
  const url = need("DATABASE_OWNER_URL"), work = await mkdtemp(join(tmpdir(), "karkhana-backup-"));
  const tool = await pgTool(url, "pg_dump");
  key(); await mkdir(dir(), { recursive: true, mode: 0o700 });
  try {
    await withDb(url, async (c) => {
      // একই মুহূর্তের ছবি: হিসাবের ছাপ ও dump দুটিই এক snapshot থেকে, তাই backup চলার সময় কাজ ঢুকলেও মেলে
      await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const snap = (await c.query("SELECT pg_export_snapshot() AS s")).rows[0].s, p = pgEnv(url);
      await writeFile(join(work, "manifest.json"), JSON.stringify({ at: new Date().toISOString(), ...(await fingerprint(c)) }), { mode: 0o600 });
      await sh(tool, [...p.args, "-Fc", "--snapshot", snap, "-f", join(work, "db.dump"), p.name], { env: p.env });
      await c.query("COMMIT");
    });
    await mkdir(join(work, "storage"));
    if (await exists(storage())) await cp(storage(), join(work, "storage"), { recursive: true });
    await sh("tar", ["-cf", join(work, "all.tar"), "-C", work, "manifest.json", "db.dump", "storage"]);
    const name = `karkhana-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.bak`, out = join(dir(), name);
    await seal(join(work, "all.tar"), out + ".part"); await rename(out + ".part", out);
    if (await exists(erased())) await copyFile(erased(), join(dir(), "erased.jsonl"));
    const old = Date.now() - KEEP_DAYS * 86_400_000;
    for (const f of await readdir(dir())) if (/^karkhana-.*\.bak$/.test(f) && f !== name && (await stat(join(dir(), f))).mtimeMs < old) await rm(join(dir(), f));
    // sync নয়, copy: এই মেশিন নষ্ট বা খালি হলেও দূরের কপি যেন না মোছে
    if (env.BACKUP_REMOTE) { await sh("rclone", ["copy", dir(), env.BACKUP_REMOTE, "--exclude", "*.part"]); await sh("rclone", ["delete", env.BACKUP_REMOTE, "--min-age", KEEP_DAYS + "d", "--include", "karkhana-*.bak"]); }
    const size = (await stat(out)).size;
    await note(url, "backup", { at: new Date().toISOString(), size, remote: !!env.BACKUP_REMOTE });
    return { file: out, size, remote: !!env.BACKUP_REMOTE };
  } finally { await rm(work, { recursive: true, force: true }); }
}
async function unpack(file, work) { await unseal(file, join(work, "all.tar")); await sh("tar", ["-xf", join(work, "all.tar"), "-C", work]); return JSON.parse(await readFile(join(work, "manifest.json"), "utf8")); }
async function load(url, work, manifest) {
  const p = pgEnv(url), tables = await withDb(url, async (c) => (await c.query(`SELECT count(*)::int AS n FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace`)).rows[0].n);
  if (tables) throw new Error("database খালি নয়। চলমান হিসাবের ওপর ফেরানো হয় না; নতুন খালি database দিন।");
  await sh(await pgTool(url, "pg_restore"), [...p.args, "-d", p.name, "--no-owner", "--exit-on-error", "--single-transaction", join(work, "db.dump")], { env: p.env });
  const bad = differences(manifest, await withDb(url, fingerprint));
  if (bad.length) throw new Error("হিসাব মেলেনি:\n" + bad.join("\n"));
}
export async function restore(file) {
  const url = need("DATABASE_OWNER_URL"), work = await mkdtemp(join(tmpdir(), "karkhana-restore-"));
  try {
    if ((await exists(storage())) && (await readdir(storage())).length) throw new Error("STORAGE_DIR খালি নয়। নতুন খালি ফোল্ডার দিন।");
    const m = await unpack(resolve(file), work); await load(url, work, m);
    await cp(join(work, "storage"), storage(), { recursive: true });
    return { from: m.at, ledgers: m.ledger.length, workers: m.rows.Worker };
  } finally { await rm(work, { recursive: true, force: true }); }
}
export async function check(file) {
  const url = need("DATABASE_OWNER_URL"), work = await mkdtemp(join(tmpdir(), "karkhana-check-")), name = "karkhana_check_" + randomBytes(4).toString("hex"), u = new URL(url);
  const f = file ? resolve(file) : join(dir(), (await readdir(dir())).filter((x) => /^karkhana-.*\.bak$/.test(x)).sort().at(-1) ?? "backup-নেই"), temp = new URL(url); temp.pathname = "/" + name;
  try {
    const m = await unpack(f, work);
    await withDb(u.href, (c) => c.query(`CREATE DATABASE ${name}`));
    try { await load(temp.href, work, m); } finally { await withDb(u.href, (c) => c.query(`DROP DATABASE ${name} WITH (FORCE)`)); }
    await note(url, "restoreTest", { at: new Date().toISOString(), ok: true, of: m.at });
    return { file: basename(f), from: m.at, ledgers: m.ledger.length };
  } catch (e) { await note(url, "restoreTest", { at: new Date().toISOString(), ok: false }).catch(() => undefined); throw e; }
  finally { await rm(work, { recursive: true, force: true }); }
}
if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]))) {
  const [cmd, file] = process.argv.slice(2), job = { run, check, restore }[cmd];
  if (!job || (cmd === "restore" && !file)) { console.error("ব্যবহার: backup.mjs run | check [ফাইল] | restore <ফাইল>"); process.exit(2); }
  try { console.log(JSON.stringify(await job(file))); if (cmd === "restore") console.log("এখন চালান: pnpm --filter @k/api erase-again (backup-এর পরে মোছা মানুষের তথ্য আবার মুছতে)"); }
  catch (e) { console.error(e.message); process.exit(1); }
}
