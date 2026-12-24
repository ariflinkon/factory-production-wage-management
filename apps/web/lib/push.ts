"use client";
import { call } from "./api";
import { isApp, Native } from "./native";
let done = false;
/** আগে জানানো হয় কেন লাগে (সেটিংস > বার্তা), তারপর permission চাওয়া। এখানে শুধু আগে দেওয়া থাকলে token পাঠায়। */
export async function registerPush(askNow = false): Promise<boolean> {
  if (!isApp() || (done && !askNow)) return false;
  let p = await Native.push.checkPermissions!().catch(() => ({ receive: "denied" }));
  if (askNow && p.receive !== "granted") p = await Native.push.requestPermissions!().catch(() => ({ receive: "denied" }));
  if (p.receive !== "granted") return false;
  done = true;
  await Native.push.addListener!("registration", (x: { value: string }) => { void call("POST", "/api/devices/push", { token: x.value }).catch(() => undefined); });
  await Native.push.addListener!("pushNotificationActionPerformed", (x: any) => { const l = x.notification?.data?.link; if (typeof l === "string" && l.startsWith("/")) location.href = l; });
  await Native.push.register!().catch(() => undefined);
  return true;
}
