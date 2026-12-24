"use client";
import { call } from "./api";
import { isApp, Native } from "./native";
let done = false;
/** Firebase-এর ফাইল ছাড়া বানানো অ্যাপে notification চাওয়াই হয় না, নইলে অ্যাপ বন্ধ হয়ে যায় */
export const canPush = () => isApp() && process.env.NEXT_PUBLIC_PUSH === "1";
/** আগে জানানো হয় কেন লাগে (সেটিংস > বার্তা), তারপর permission চাওয়া। এখানে শুধু আগে দেওয়া থাকলে token পাঠায়। */
export async function registerPush(askNow = false): Promise<boolean> {
  if (!canPush() || (done && !askNow)) return false;
  let p = await Native.push.checkPermissions!().catch(() => ({ receive: "denied" }));
  if (askNow && p.receive !== "granted") p = await Native.push.requestPermissions!().catch(() => ({ receive: "denied" }));
  if (p.receive !== "granted") return false;
  done = true;
  await Native.push.addListener!("registration", (x: { value: string }) => { void call("POST", "/api/devices/push", { token: x.value }).catch(() => undefined); });
  await Native.push.addListener!("pushNotificationActionPerformed", (x: any) => { const l = x.notification?.data?.link; if (typeof l === "string" && l.startsWith("/")) window.dispatchEvent(new CustomEvent("go", { detail: l })); });
  await Native.push.register!().catch(() => undefined);
  return true;
}
