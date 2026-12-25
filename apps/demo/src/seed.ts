/** node-এ একবার চলে: PGlite-এ migration ও ডেমো কারখানা বসিয়ে পুরো database একটি ফাইলে রাখে */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { PGlite } from "@electric-sql/pglite";
import { forward } from "./dates.ts";
import { plain, use } from "./shim/pg.ts";
const root = process.argv[2]!, out = process.argv[3]!, t0 = Date.now(), log = (s: string) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);
const lite = await PGlite.create({ serializers: plain }); use(lite);
await lite.exec(`CREATE ROLE karkhana_app; CREATE ROLE karkhana_platform;`);
const dir = root + "/packages/db/prisma/migrations";
for (const m of readdirSync(dir).filter((x) => /^\d/.test(x)).sort()) await lite.exec(readFileSync(`${dir}/${m}/migration.sql`, "utf8"));
log("migrations");
const { seedDemo } = await import("../../api/src/demo.ts");
for (const l of await seedDemo()) log(l);
await lite.exec("VACUUM FULL"); await lite.exec("SELECT pg_switch_wal()"); await lite.exec("CHECKPOINT");
// শেষ checkpoint-এর আগের WAL আর লাগে না; ওগুলোই ফাইলটির বেশির ভাগ
const wal = (await lite.query<{ f: string }>("SELECT pg_walfile_name(pg_current_wal_insert_lsn()) f")).rows[0]!.f, tar = Buffer.from(await (await lite.dumpDataDir("none")).arrayBuffer()), keep: Buffer[] = [];
for (let at = 0; at + 512 <= tar.length;) {
  const head = tar.subarray(at, at + 512), name = head.subarray(0, 100).toString().replace(/\0.*$/s, ""), size = parseInt(head.subarray(124, 136).toString().replace(/\0/g, "").trim() || "0", 8), end = at + 512 + Math.ceil(size / 512) * 512;
  if (!(/pg_wal\/[0-9A-F]{24}$/.test(name) && !name.endsWith(wal))) keep.push(tar.subarray(at, end));
  at = end;
}
writeFileSync(out + "/data.tgz", gzipSync(Buffer.concat(keep), { level: 9 }));
writeFileSync(out + "/data.json", JSON.stringify({ made: Date.now() }));
log("saved");
// ফাইলটি পাঁচ সপ্তাহ পরের দিনে খুলে দেখা: তারিখ সরার পরও প্রতিটি হিসাব মেলে
const later = await PGlite.create({ loadDataDir: new File([readFileSync(out + "/data.tgz")], "data.tgz"), serializers: plain }); use(later);
const one = async (q: string) => (await later.query<{ v: string }>(q)).rows.map((r) => r.v).join(), probe = `SELECT string_agg("workerId" || "date" || "status", ',' ORDER BY "workerId", "date") v FROM "Attendance"`, last = `SELECT max("date") v FROM "WorkEntry"`, net = `SELECT sum("net")::text v FROM "WageSlip"`;
const was = [await one(last), await one(net), (await one(probe)).length], moved = await forward(later, Date.now(), Date.now() + 38 * 86_400_000), now = [await one(last), await one(net), (await one(probe)).length];
const { reconcile } = await import("../../api/src/lib/jobs.ts"), wrong = await reconcile();
if (moved !== 35 || Date.parse(String(now[0])) - Date.parse(String(was[0])) !== 35 * 86_400_000 || now[1] !== was[1] || now[2] !== was[2] || wrong.some((w) => w.wrong)) throw new Error("dates: " + JSON.stringify({ moved, was, now, wrong }));
log("dates ok"); process.exit(0);
