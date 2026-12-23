import { db } from "./db.ts";
const DEFAULTS: Record<string, any> = {
  brand: { name: "উৎপাদন ও মজুরি", nameEn: "Production & Wages", color: "#C2480A", logoLight: null, logoDark: null, icon: null, favicon: null, version: 0 },
  support: { whatsapp: null },
  channels: { whatsapp: { on: false, packages: [], quota: 0 }, sms: { on: false, packages: [], quota: 0 }, email: { on: false, packages: [], quota: 0 } },
  share: { on: true },
  ai: { on: false },
  modules: {},
  pixel: { metaId: null },
};
let cache = new Map<string, { at: number; v: any }>();
export async function platformSetting<T = any>(key: string): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 5_000) return hit.v;
  const row = await db.platform.platformSetting.findUnique({ where: { key } });
  const v = { ...DEFAULTS[key], ...(row?.value as object) };
  cache.set(key, { at: Date.now(), v });
  return v as T;
}
export async function savePlatformSetting(key: string, value: object, by: string) {
  await db.platform.platformSetting.upsert({ where: { key }, create: { key, value, updatedBy: by }, update: { value, updatedBy: by } });
  cache = new Map();
}
export async function publicBrand() {
  const b = await platformSetting("brand");
  const file = (k: string) => (b[k] ? `/brand/${k}?v=${b.version}` : null);
  return { name: b.name, nameEn: b.nameEn, color: b.color, logoLight: file("logoLight"), logoDark: file("logoDark"), icon: file("icon"), favicon: file("favicon") };
}
