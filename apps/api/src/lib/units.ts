import { bad, type Ctx } from "./http.ts";
interface Move { workerId: string; fromUnitId: string | null; date: string }
/** বদলি লেখা। আগের বদলির চেয়ে পুরোনো তারিখ নিলে কোন দিনে কোথায় ছিল তা আর বোঝা যেত না। */
export async function moveUnit(x: Pick<Ctx, "db" | "me">, w: { id: string; name: string; unitId: string | null }, toUnitId: string | null, date: string, note?: string | null) {
  const last = await x.db.transfer.findFirst({ where: { workerId: w.id }, orderBy: { date: "desc" } });
  if (last && last.date > date) throw bad(`${w.name} এর পরের তারিখে একবার বদলি হয়েছেন। তার আগের তারিখ দেওয়া যায় না।`, "There is a later transfer for this worker.");
  await x.db.transfer.create({ data: { workerId: w.id, fromUnitId: w.unitId, toUnitId, date, note, by: x.me.memberId } as any });
}
/** ওই দিনে শ্রমিক কোন ইউনিটে ছিলেন: ওই দিনের পরের প্রথম বদলি যেখান থেকে, না থাকলে এখন যেখানে */
export function unitAt(moves: Move[], workerId: string, now: string | null, date: string): string | null {
  const next = moves.filter((m) => m.workerId === workerId && m.date > date).reduce<Move | null>((a, m) => (a && a.date <= m.date ? a : m), null);
  return next ? next.fromUnitId : now;
}
