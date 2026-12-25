/** ব্র্যান্ডের পুরো চেহারা: নাম, টাইটেল, ছবি, দুটি রং ও ফন্ট। সেভ হয় এখানেই, আমাদের অ্যাডমিন বা GeckoX-এর Branding পাতা যেখান থেকেই আসুক। */
import { contrast } from "@k/core";
import { config } from "./config.ts";
import { decodeUpload, putRaw } from "./files.ts";
import { bad } from "./http.ts";
import { platformSetting, publicBrand, savePlatformSetting } from "./platform.ts";
export const PICS = ["logoLight", "logoDark", "icon", "favicon", "mail", "app"] as const;
/** main: বাটন ও লিংক। accent: গাঢ় মেনু ও TV-র দাগ। */
export const THEMES = [
  { name: "Safety orange", main: "#C2480A", accent: "#F28C4B" }, { name: "Workshop blue", main: "#1D5FA8", accent: "#7FB8F0" }, { name: "Pine", main: "#1F6B45", accent: "#7FD1A3" }, { name: "Leather", main: "#8A4B1F", accent: "#E0A878" },
  { name: "Petrol", main: "#0F6674", accent: "#6CC9D6" }, { name: "Plum", main: "#7A2E63", accent: "#E39BCB" }, { name: "Brass", main: "#7A5A0A", accent: "#E8C25A" }, { name: "Indigo", main: "#4A3FA0", accent: "#B3ABF0" },
];
/** অ্যাডমিনে নাম, CSS-এর নাম, apps/web/public/brand-fonts-এর ফাইল। anek ভেতরেই আছে। */
export const FONTS = {
  font: { anek: ["Anek Bangla", "Anek Bangla", "anek-bangla-bengali"], noto: ["Noto Sans Bengali", "Noto Sans Bengali Brand", "noto-sans-bengali-bengali"], baloo: ["Baloo Da 2", "Baloo Da 2", "baloo-da-2-bengali"], serif: ["Noto Serif Bengali", "Noto Serif Bengali", "noto-serif-bengali-bengali"] },
  fontEn: { anek: ["Anek", "Anek Latin", "anek-bangla-latin"], inter: ["Inter", "Inter", "inter-latin"], source: ["Source Sans 3", "Source Sans 3", "source-sans-3-latin"], atkinson: ["Atkinson Hyperlegible Next", "Atkinson Hyperlegible Next", "atkinson-hyperlegible-next-latin"] },
} as Record<"font" | "fontEn", Record<string, [string, string, string]>>;
const RANGE = { font: "U+0951-0952,U+0964-0965,U+0980-09FE,U+200C-200D,U+20B9,U+25CC", fontEn: "U+0000-00FF,U+2010-2027,U+2030-205E,U+2190-2193,U+2212" };
const path = (file: string) => `/brand-fonts/${file}-wght-normal.woff2`;
/** শুরুর ফন্টে কিছুই লোড করতে হয় না */
export const letters = (font: string, fontEn: string) => (font === "anek" && fontEn === "anek" ? [] : ([["fontEn", fontEn], ["font", font]] as const).map(([k, v]) => { const [, family, file] = FONTS[k][v] ?? FONTS[k].anek!; return { family, file: path(file), range: RANGE[k] }; }));

/** বাটনে সাদা লেখা, হালকা জমিনে রঙিন লেখা, গাঢ় মেনুতে সহায়ক রং: সব পড়া যেতে হবে (WCAG AA ৪.৫) */
export function checkColours(main: string, accent: string) {
  const worst = Math.min(contrast(main, "#FFFFFF"), contrast(main, "#F4F5F6")), side = Math.min(contrast(accent, "#263340"), contrast(accent, "#1A2027"));
  if (worst < 4.5) throw bad(`এই রঙে সাদা লেখা পড়া যায় না (contrast ${worst.toFixed(1)}, লাগবে ৪.৫)। আরও গাঢ় রং দিন।`, `The main colour cannot be read: contrast is ${worst.toFixed(1)}, at least 4.5 is needed. Pick a darker colour.`, "CONTRAST");
  if (side < 4.5) throw bad(`সহায়ক রং গাঢ় মেনুতে পড়া যায় না (contrast ${side.toFixed(1)}, লাগবে ৪.৫)। আরও হালকা রং দিন।`, `The supporting colour cannot be read on the dark menu: contrast is ${side.toFixed(1)}, at least 4.5 is needed. Pick a lighter colour.`, "CONTRAST");
}
/** যা এসেছে শুধু তা বদলায়। ছবি data URL বা base64, null মানে সরানো। আগের চেহারাটি before-এ থাকে। */
export async function saveBrand(sent: Record<string, any>, by: string) {
  const { before: _b, ...old } = await platformSetting("brand"), version = (old.version ?? 0) + 1, next: any = { ...old, version, before: old };
  for (const k of ["name", "nameEn", "title", "titleEn", "color", "accent", "font", "fontEn"]) if (sent[k] !== undefined) next[k] = sent[k];
  const recoloured = next.color.toLowerCase() !== old.color.toLowerCase() || next.accent.toLowerCase() !== old.accent.toLowerCase();
  if (recoloured) checkColours(next.color, next.accent);
  // ফোনের PNG আগের আইকন বা রং থেকে আঁকা ছিল
  if (recoloured || sent.icon !== undefined) next.app = null;
  for (const k of PICS) { const v = sent[k]; if (v === null) next[k] = null; else if (v) { const up = decodeUpload(v, { max: 2_097_152 }); await putRaw(`platform/${k}-${version}`, up.bytes); next[k] = { path: `platform/${k}-${version}`, mime: up.mime, v: version }; } }
  await savePlatformSetting("brand", next, by);
}
/** এখনকার আর আগের চেহারা জায়গা বদলায়, তাই আবার চাপলে এখনকারটি ফেরে */
export async function brandBack(by: string) {
  const { before, ...now } = await platformSetting("brand");
  if (!before) return false;
  await savePlatformSetting("brand", { ...before, version: (now.version ?? 0) + 1, before: now }, by);
  return true;
}
const at = (p: string | null) => p && config.appUrl + p;
const markOf = (color: string, accent: string) => `/mark/${color.slice(1).toLowerCase()}-${accent.slice(1).toLowerCase()}.svg`;
/** GeckoX-এর login পাতা ও ইমেইল আমাদের নাম, লোগো ও রঙে দেখায়। mail PNG হতে হয়, কারণ ইমেইলে SVG দেখায় না। */
export async function face() {
  const b = await publicBrand(), raw = await platformSetting("brand");
  return { name: b.name, name_en: b.nameEn, title: b.title, title_en: b.titleEn, pictures: { light: at(b.logoLight), dark: at(b.logoDark), icon: at(b.icon), favicon: at(b.favicon), mail: at(b.mail) ?? (raw.logoLight?.mime === "image/png" ? at(b.logoLight) : null), app: at(b.app), mark: at(markOf(b.color, b.accent)) }, colours: { main: b.color, accent: b.accent, deep: "#263340", ground: "#f4f5f6", ink: "#1a2027" } };
}
/** GeckoX-এর Branding পাতার জন্য: এখন কী আছে, কী বাছা যায়, আগে কী ছিল */
export async function brandPage() {
  const raw = await platformSetting("brand"), names = (k: "font" | "fontEn") => Object.fromEntries(Object.entries(FONTS[k]).map(([id, f]) => [id, f[0]])), files = (k: "font" | "fontEn") => Object.fromEntries(Object.entries(FONTS[k]).map(([id, f]) => [id, at(path(f[2]))]));
  return { ...(await face()), title: raw.title, title_en: raw.titleEn, main: raw.color, accent: raw.accent, themes: THEMES, font: raw.font, fonts: names("font"), font_en: raw.fontEn, fonts_en: names("fontEn"), font_files: { bn: files("font"), en: files("fontEn") }, mark: `${config.appUrl}/mark/{main}-{accent}.svg`, before: raw.before ? { name: raw.before.name, name_en: raw.before.nameEn } : null };
}
/** ছবি না দিলে নামের প্রথম অক্ষর, ব্র্যান্ডের রঙে */
export async function mark(main: string) {
  const letter = [...new Intl.Segmenter("bn").segment((await platformSetting("brand")).name.trim())][0]?.segment ?? "", safe = letter.replace(/[<>&"']/g, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="10" fill="#${main}"/><text x="32" y="45" text-anchor="middle" font-family="'Anek Bangla','Noto Sans Bengali','Nirmala UI',sans-serif" font-size="38" font-weight="700" fill="#fff">${safe}</text></svg>`;
}
export async function manifest() {
  const b = await publicBrand(), icon = b.icon ?? markOf(b.color, b.accent);
  return { name: b.title, short_name: b.name, lang: "bn", start_url: "/", scope: "/", display: "standalone", background_color: "#f4f5f6", theme_color: "#263340", icons: [...(b.app ? [{ src: b.app, sizes: "512x512", type: "image/png" }] : []), { src: icon, sizes: "any" }] };
}
