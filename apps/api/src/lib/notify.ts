import type { Ctx } from "./http.ts";
import type { Role } from "@k/core";
/** মালিক যা বন্ধ রেখেছেন তা যায় না; ফোনে পাঠানো হয় আলাদা কাজে (lib/push.ts), যাতে এন্ট্রি আটকে না থাকে */
export async function notify(x: Pick<Ctx, "db"> & { me?: Ctx["me"] }, roles: Role[], kind: string, title: string, body: string, link?: string) {
  const who = await x.db.member.findMany({ where: { role: { in: roles }, active: true } });
  const list = who.filter((m) => m.id !== x.me?.memberId && (m.notify as Record<string, boolean>)[kind] !== false);
  if (list.length) await x.db.notification.createMany({ data: list.map((m) => ({ memberId: m.id, kind, title, body, link })) as any });
}
