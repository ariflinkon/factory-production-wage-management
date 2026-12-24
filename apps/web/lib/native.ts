"use client";
import { Capacitor, registerPlugin } from "@capacitor/core";
/** ফোনের কাজগুলো এক জায়গায়। plugin apps/mobile-এ বসানো; ব্রাউজারে এগুলো ডাকা হয় না। */
export const isApp = () => Capacitor.isNativePlatform();
export const platform = () => Capacitor.getPlatform();
interface Plug { [k: string]: (a?: any, b?: any) => Promise<any> }
const plug = (name: string) => registerPlugin<Plug>(name);
export const Native = { browser: plug("Browser"), app: plug("App"), share: plug("Share"), fs: plug("Filesystem"), push: plug("PushNotifications"), secure: plug("SecureStore"), lock: plug("BiometricLock"), printer: plug("ThermalPrinter"), sqlite: plug("CapacitorSQLite") };
/** token ও চাবি: ফোনে Keystore/Keychain, নিজের plugin দিয়ে; ব্রাউজারের টেস্ট build-এ localStorage */
export const secure = {
  get: async (k: string): Promise<string | null> => (isApp() ? (await Native.secure.get!({ key: k })).value ?? null : localStorage.getItem("k." + k)),
  set: async (k: string, v: string) => { if (isApp()) await Native.secure.set!({ key: k, value: v }); else localStorage.setItem("k." + k, v); },
  remove: async (k: string) => { if (isApp()) await Native.secure.remove!({ key: k }); else localStorage.removeItem("k." + k); },
};
const base64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]!); r.onerror = () => no(r.error); r.readAsDataURL(b); });
export async function saveFileOnPhone(blob: Blob, name: string, text?: string) {
  const f = await Native.fs.writeFile!({ path: name, data: await base64(blob), directory: "CACHE" });
  await Native.share.share!({ title: name, text, url: f.uri }).catch(() => undefined);
}
