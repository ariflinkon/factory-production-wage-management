import type { PGlite } from "@electric-sql/pglite";
const DAY = 86_400_000, dhaka = (ms: number) => Math.floor((ms + 6 * 3_600_000) / DAY), move = (s: string, n: number) => s.replace(/\b20\d\d-\d\d-\d\d\b/g, (d) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10));
/** নমুনার তারিখ আজকের কাছে আনে। পুরো সপ্তাহ ধরে সরে, তাই শুক্রবার শুক্রবারই থাকে ও সাপ্তাহিক হিসাব ভাঙে না। */
export async function forward(lite: PGlite, made: number, now = Date.now()): Promise<number> {
  const n = Math.floor((dhaka(now) - dhaka(made)) / 7) * 7; if (n <= 0) return 0;
  await lite.transaction(async (tx) => {
    await tx.exec("SET LOCAL session_replication_role = replica");
    const cols = (await tx.query<{ t: string; c: string; d: string }>(`SELECT c.table_name t, c.column_name c, c.data_type d FROM information_schema.columns c JOIN information_schema.tables b USING (table_schema, table_name) WHERE c.table_schema = 'public' AND b.table_type = 'BASE TABLE' AND (c.data_type IN ('text', 'jsonb') OR c.data_type LIKE 'timestamp%')`)).rows, by = Map.groupBy(cols, (x) => x.t);
    for (const [t, list] of by) {
      const stamps = list.filter((x) => x.d.startsWith("timestamp")).map((x) => `"${x.c}" = "${x.c}" + interval '${n} days'`), dates: string[] = [];
      for (const x of t === "AuditLog" ? [] : list.filter((y) => !y.d.startsWith("timestamp"))) {
        const v = (await tx.query<{ v: string }>(`SELECT DISTINCT "${x.c}"::text v FROM "${t}" WHERE "${x.c}"::text ~ '\\m20\\d\\d-\\d\\d-\\d\\d\\M'`)).rows.map((r) => r.v);
        if (!v.length) continue;
        if (v.every((s) => s.length === 10)) { dates.push(x.c); continue; }
        for (const s of v) await tx.query(`UPDATE "${t}" SET "${x.c}" = $1${x.d === "jsonb" ? "::jsonb" : ""} WHERE "${x.c}"::text = $2`, [move(s, n), s]);
      }
      // দুই ধাপে, যাতে সরানোর মাঝপথে একই তারিখের দুটি সারি না হয়
      const set = [...stamps, ...dates.map((c) => `"${c}" = 'x' || to_char("${c}"::date + ${n}, 'YYYY-MM-DD')`)];
      if (set.length) await tx.exec(`UPDATE "${t}" SET ${set.join(", ")}`);
      if (dates.length) await tx.exec(`UPDATE "${t}" SET ${dates.map((c) => `"${c}" = ltrim("${c}", 'x')`).join(", ")}`);
    }
  });
  return n;
}
