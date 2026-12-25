/** `pg`-এর জায়গায় PGlite: একই PostgreSQL, browser-এর ভেতরে, একটিই connection। Transaction-এর ভেতরে transaction এলে savepoint হয়। */
import type { PGlite } from "@electric-sql/pglite";
import types from "pg-types";
let lite: PGlite, depth = 0;
export const use = (p: PGlite) => { lite = p; };
const same = (v: string) => v, raw = Object.fromEntries(Object.values(types.builtins).concat([1000, 1001, 1005, 1007, 1009, 1014, 1015, 1016, 1021, 1022, 1115, 1182, 1183, 1185, 1231, 2951, 199, 3807, 1028]).map((o) => [o, same]));
/** PGlite মান বদলায় না; pg-এর মতো সব মান লেখা হয়ে যায় */
export const plain = new Proxy({}, { get: () => (v: unknown) => v, has: () => true }) as Record<number, (v: any) => string>;
const item = (v: any): string => (v == null ? "NULL" : Array.isArray(v) ? list(v) : `"${text(v)!.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`), list = (v: any[]) => `{${v.map(item).join(",")}}`;
function text(v: any): string | null {
  if (v == null) return null;
  if (v instanceof Uint8Array) return "\\x" + Array.from(v, (b) => b.toString(16).padStart(2, "0")).join("");
  if (Array.isArray(v)) return list(v);
  if (v instanceof Date) return v.toISOString();
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}
class Client {
  on() { return this; } removeListener() { return this; } release() { /* একটিই connection */ }
  async connect() { return this; } async end() { /* */ }
  async query(q: any, values?: any[]) {
    let sql = String(q.text ?? q); const word = /^\s*(BEGIN|COMMIT|ROLLBACK)\s*;?\s*$/i.exec(sql)?.[1]?.toUpperCase();
    if (word === "BEGIN") { if (depth++) sql = `SAVEPOINT k${depth}`; }
    else if (word) { const at = depth--; if (at > 1) sql = word === "COMMIT" ? `RELEASE SAVEPOINT k${at}` : `ROLLBACK TO SAVEPOINT k${at}`; }
    else if (/^\s*SET TRANSACTION/i.test(sql) && depth > 1) return { fields: [], rows: [], rowCount: 0 };
    const r = await lite.query<any[]>(sql, (q.values ?? values ?? []).map(text), { rowMode: "array", parsers: raw }), read = r.fields.map((f) => (q.types ?? types).getTypeParser(f.dataTypeID, "text"));
    return { fields: r.fields, rows: r.rows.map((row) => row.map((v, i) => (v == null ? null : typeof v === "string" ? read[i]!(v) : v))), rowCount: r.affectedRows ?? r.rows.length };
  }
}
export class Pool extends Client {}
export { Client, types };
export default { Pool, Client, types };
