import { db } from "./db.ts";
const DEFAULTS: Record<string, any> = {
  brand: { name: "উৎপাদন ও মজুরি", nameEn: "Production & Wages", title: null, titleEn: null, color: "#C2480A", accent: "#F28C4B", font: "anek", fontEn: "anek", logoLight: null, logoDark: null, icon: null, favicon: null, mail: null, app: null, version: 0 },
  support: { whatsapp: null },
  channels: { whatsapp: { on: false, packages: [], quota: 0 }, sms: { on: false, packages: [], quota: 0 }, email: { on: false, packages: [], quota: 0 } },
  share: { on: true },
  ai: { on: false },
  modules: {},
  pixel: { metaId: null },
};
/** টাইটেল না দিলে নামটিই। নামও শুরুরটি হলে এই দুটি। */
const TITLE = { bn: "কারখানার উৎপাদন ও মজুরি সিস্টেম", en: "Factory Production & Wages System" };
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
  const file = (k: string) => (b[k] ? `/brand/${k}?v=${b[k].v ?? b.version}` : null);
  const { letters } = await import("./brand.ts");
  const start = DEFAULTS.brand;
  return { name: b.name, nameEn: b.nameEn, title: b.title ?? (b.name === start.name ? TITLE.bn : b.name), titleEn: b.titleEn ?? (b.nameEn === start.nameEn ? TITLE.en : b.nameEn), color: b.color, accent: b.accent, letters: letters(b.font, b.fontEn), logoLight: file("logoLight"), logoDark: file("logoDark"), icon: file("icon"), favicon: file("favicon"), mail: file("mail"), app: file("app") };
}
