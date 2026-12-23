import type { Tx } from "@k/db";
import type { Ctx } from "./http.ts";
import { Fail } from "./http.ts";
export type Book = "wage" | "advance" | "cash" | "party" | "pf";
export interface Post { book: Book; subjectId: string; date: string; amount: number; kind: string; refType?: string; refId?: string | null; correctsId?: string; note?: string | null; runId?: string }
/** ledger-এ লেখার একমাত্র পথ। Balance একই transaction-এ database trigger বদলায়। */
export async function post(tx: Tx, by: string | null, rows: Post[]) {
  const list = rows.filter((r) => r.amount !== 0);
  if (list.length) await tx.ledgerEntry.createMany({ data: list.map((r) => ({ ...r, by })) as any });
}
export async function balance(tx: Tx, book: Book, subjectId: string): Promise<number> {
  return Number((await tx.balance.findFirst({ where: { book, subjectId } }))?.amount ?? 0);
}
export async function balances(tx: Tx, book: Book, ids?: string[]): Promise<Map<string, number>> {
  return new Map((await tx.balance.findMany({ where: { book, ...(ids ? { subjectId: { in: ids } } : {}) } })).map((b) => [b.subjectId, Number(b.amount)]));
}
/** বন্ধ দিন বা মাসে নতুন এন্ট্রি নয় */
export async function openPeriod(x: Pick<Ctx, "db">, date: string) {
  const c = await x.db.periodClose.findFirst({ where: { active: true, OR: [{ kind: "month", period: date.slice(0, 7) }, { kind: "day", period: date }] } });
  if (c) throw new Fail(423, "PERIOD_CLOSED", "এই তারিখের হিসাব বন্ধ। আজকের তারিখ দিন, অথবা মালিক কারণ লিখে খুলবেন।", "This period is closed. Use today's date, or the owner can reopen it.");
}
export const defaultAccount = async (tx: Tx) => (await tx.account.findFirstOrThrow({ where: { kind: "cash", active: true }, orderBy: { createdAt: "asc" } })).id;
export async function nextNo(tx: Tx, key: string): Promise<number> {
  const r = await tx.$queryRaw<{ value: number }[]>`INSERT INTO "Counter" ("id", "factoryId", "key", "value") VALUES (gen_random_uuid(), current_factory(), ${key}, 1)
    ON CONFLICT ("factoryId", "key") DO UPDATE SET "value" = "Counter"."value" + 1 RETURNING "value"`;
  return r[0]!.value;
}
