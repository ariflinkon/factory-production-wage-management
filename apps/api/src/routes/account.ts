import { z } from "zod";
import { bad, conflict, Fail, route } from "../lib/http.ts";
import { db } from "../lib/db.ts";
/** সব প্যাকেজেই খোলা। ৩০ দিন পর আসল মোছা, যাতে ভুল হলে সাপোর্ট ফেরাতে পারে। */
route("post", "/api/account/delete", { perm: "export.all", readonlyOk: true, anyClient: true, body: z.object({ name: z.string() }) }, async (x) => {
  const f = await x.db.factory.findUniqueOrThrow({ where: { id: x.me.factoryId }, select: { name: true, isDemo: true } });
  if (f.isDemo) throw new Fail(403, "DEMO", "ডেমো কারখানা মোছা যায় না।", "The demo factory cannot be deleted.");
  if (x.body.name.trim() !== f.name.trim()) throw bad("নিশ্চিত করতে কারখানার নাম হুবহু লিখুন।", "Type the factory name exactly to confirm.");
  await x.audit("delete_account", "Factory", x.me.factoryId);
  const now = new Date(), purgeAt = new Date(now.getTime() + 30 * 86_400_000);
  await db.platform.factory.update({ where: { id: x.me.factoryId }, data: { deletedAt: now, purgeAt } });
  await db.platform.session.updateMany({ where: { factoryId: x.me.factoryId, revokedAt: null }, data: { revokedAt: now } });
  await db.platform.device.updateMany({ where: { factoryId: x.me.factoryId }, data: { status: "revoked" } });
  await db.platform.publicLink.updateMany({ where: { factoryId: x.me.factoryId, revokedAt: null }, data: { revokedAt: now } });
  await db.platform.platformAudit.create({ data: { by: "owner", action: "delete_account", factoryId: x.me.factoryId } });
  return { purgeAt };
});
export { conflict };
