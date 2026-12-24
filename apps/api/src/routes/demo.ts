import { z } from "zod";
import { api, clientIp, Fail, limit, parse, readJson } from "../lib/http.ts";
import { db } from "../lib/db.ts";
import { cookie, newSession } from "../lib/session.ts";
/** login ছাড়া ডেমো কারখানা। লেখা যায়, প্রতি রাতে আগের অবস্থায় ফেরে। */
api.get("/api/demo", async (c) => c.json({ kinds: (await db.platform.factory.findMany({ where: { isDemo: true, deletedAt: null }, orderBy: { createdAt: "asc" }, select: { kind: true, name: true } })) }));
api.post("/api/demo", async (c) => {
  await limit("demo|" + clientIp(c), 30, 3600);
  const b = parse(z.object({ kind: z.string().max(30), role: z.enum(["owner", "manager", "supervisor", "accountant", "storekeeper"]) }), await readJson(c));
  const f = await db.platform.factory.findFirst({ where: { isDemo: true, kind: b.kind, deletedAt: null } });
  const m = f && (await db.tenant(f.id, (tx) => tx.member.findFirst({ where: { role: b.role, active: true }, orderBy: { createdAt: "asc" } })));
  if (!f || !m) throw new Fail(404, "NO_DEMO", "ডেমো এখন চালু নেই। একটু পর আবার দেখুন।", "The demo is not available right now.");
  const s = await newSession({ factoryId: f.id, memberId: m.id, client: "web", kind: "demo", days: 1, userAgent: c.req.header("user-agent") });
  cookie(c, "ks", s.token, 86_400);
  return c.json({ ok: true });
});
