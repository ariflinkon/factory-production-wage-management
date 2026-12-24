"use client";
import { isApp, Native, secure } from "./native";
/** ফোনে রাখা তথ্যের একটিই interface; ওয়েবে IndexedDB, অ্যাপে encrypted SQLite */
export interface Entry { id: string; kind: "work" | "attendance"; data: Record<string, any>; deviceAt: string; state: "phone" | "sent" | "review"; why?: string; who: string; label: string; at: number }
export interface Store { put(e: Entry): Promise<void>; all(): Promise<Entry[]>; remove(ids: string[]): Promise<void>; keep(key: string, value: unknown): Promise<void>; kept<T>(key: string): Promise<T | null>; wipe(): Promise<void> }
class Idb implements Store {
  private db = new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open("karkhana", 1); r.onupgradeneeded = () => { r.result.createObjectStore("entry", { keyPath: "id" }); r.result.createObjectStore("kv"); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  private async run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> { const db = await this.db; return new Promise((ok, no) => { const tx = db.transaction(store, mode), q = fn(tx.objectStore(store)); tx.oncomplete = () => ok((q as IDBRequest<T>)?.result); tx.onerror = () => no(tx.error); tx.onabort = () => no(tx.error); }); }
  put = async (e: Entry) => { await this.run("entry", "readwrite", (s) => s.put(e)); };
  all = async () => ((await this.run<Entry[]>("entry", "readonly", (s) => s.getAll())) ?? []).sort((a, b) => a.at - b.at);
  remove = async (ids: string[]) => { await this.run("entry", "readwrite", (s) => { for (const i of ids) s.delete(i); }); };
  keep = async (k: string, v: unknown) => { await this.run("kv", "readwrite", (s) => s.put(v, k)); };
  kept = async <T,>(k: string) => ((await this.run<T>("kv", "readonly", (s) => s.get(k))) ?? null) as T | null;
  wipe = async () => { await this.run("entry", "readwrite", (s) => s.clear()); await this.run("kv", "readwrite", (s) => s.clear()); };
}
class Sqlite implements Store {
  private o = { database: "karkhana", readonly: false };
  private open: Promise<void> = (async () => {
    const q = Native.sqlite;
    if (!(await q.isSecretStored!()).result) { const key = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join(""); await q.setEncryptionSecret!({ passphrase: key }); }
    await q.createConnection!({ ...this.o, version: 1, encrypted: true, mode: "secret" }).catch(() => undefined);
    await q.open!(this.o);
    // plugin শুধু ";\n"-এ আলাদা বাক্য চেনে; এক লাইনে দিলে দ্বিতীয় টেবিলটি চুপচাপ বাদ পড়ে
    await q.execute!({ ...this.o, statements: "CREATE TABLE IF NOT EXISTS entry (id TEXT PRIMARY KEY, at INTEGER NOT NULL, body TEXT NOT NULL);\nCREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);" });
  })();
  private async run(statement: string, values: unknown[]) { await this.open; await Native.sqlite.run!({ ...this.o, statement, values }); }
  private async query(statement: string, values: unknown[]): Promise<any[]> { await this.open; return ((await Native.sqlite.query!({ ...this.o, statement, values })).values ?? []).filter((r: any) => !r.ios_columns); }
  put = (e: Entry) => this.run("INSERT OR REPLACE INTO entry (id, at, body) VALUES (?, ?, ?)", [e.id, e.at, JSON.stringify(e)]);
  all = async () => (await this.query("SELECT body FROM entry ORDER BY at", [])).map((r) => JSON.parse(r.body) as Entry);
  remove = async (ids: string[]) => { for (const i of ids) await this.run("DELETE FROM entry WHERE id = ?", [i]); };
  keep = (k: string, v: unknown) => this.run("INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)", [k, JSON.stringify(v)]);
  kept = async <T,>(k: string) => { const r = await this.query("SELECT v FROM kv WHERE k = ?", [k]); return r[0] ? (JSON.parse(r[0].v) as T) : null; };
  wipe = async () => { await this.run("DELETE FROM entry", []); await this.run("DELETE FROM kv", []); };
}
let made: Store | null = null;
export const store = (): Store => (made ??= isApp() ? new Sqlite() : new Idb());
export { secure };
