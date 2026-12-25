"use client";
import { ask, n, Note, t } from "@k/ui";
import { APP, call, DEMO, session } from "./api";
import { forget } from "./hooks";
import { outbox } from "./outbox";
export async function signOut() {
  if (DEMO) return (await import("./demo")).leaveDemo();
  const w = outbox.waiting();
  if (!(await ask(t("বের হবেন?", "Sign out?"), w ? <Note tone="bad">{t(`${n(w)}টি এন্ট্রি এখনো ফোনে, পাঠানো হয়নি। নেট এলে আগে পাঠান। বের হলেও এগুলো ফোনে থাকবে, কিন্তু আপনি আবার না ঢুকলে যাবে না।`, `${w} entries are still on this phone. Send them first. They stay here, but go out only when you sign in again.`)}</Note> : t("আবার ঢুকতে PIN বা GeckoX account লাগবে।", "You will need your PIN or GeckoX account to come back."), t("বের হন", "Sign out"), !!w))) return;
  await call("POST", "/api/auth/logout").catch(() => undefined);
  await session.set({ token: null }); forget(); location.href = APP ? "/" : "/welcome";
}
