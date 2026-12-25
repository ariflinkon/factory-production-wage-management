/** সুপার অ্যাডমিনের সেভ করা নাম, রং ও আইকন অ্যাপের প্রজেক্টে বসায়। ঠিকানা জানা থাকলে build-web.mjs নিজেই ডাকে। */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const here = resolve(import.meta.dirname, ".."), res = resolve(here, "android/app/src/main/res");
const change = (path, swaps) => { let s = readFileSync(path, "utf8"); for (const [find, put] of swaps) s = s.replace(find, () => put); writeFileSync(path, s); };
export default async function brand(url) {
  const r = await fetch(url + "/api/brand"); if (!r.ok) throw new Error(`ব্র্যান্ড আসেনি: HTTP ${r.status}`);
  const b = await r.json(), name = b.name.replace(/[<>&"'\\]/g, "").trim();
  if (!name || !/^#[0-9a-f]{6}$/i.test(b.color)) throw new Error("ব্র্যান্ড অসম্পূর্ণ");
  change(resolve(res, "values/strings.xml"), ["app_name", "title_activity_main"].map((k) => [new RegExp(`<string name="${k}">.*?</string>`), `<string name="${k}">${name}</string>`]));
  change(resolve(res, "values/colors.xml"), [[/<color name="colorAccent">.*?<\/color>/, `<color name="colorAccent">${b.color}</color>`]]);
  change(resolve(res, "values/ic_launcher_background.xml"), [[/<color name="ic_launcher_background">.*?<\/color>/, `<color name="ic_launcher_background">${b.color}</color>`]]);
  change(resolve(here, "capacitor.config.json"), [[/"appName": ".*?"/, `"appName": "${name}"`]]);
  const plist = resolve(here, "ios/App/App/Info.plist");
  if (existsSync(plist)) change(plist, [[/(?<=<key>CFBundleDisplayName<\/key>\s*<string>).*?(?=<\/string>)/, name]]);
  // GeckoX-এর অ্যাডমিন আইকন থেকে ৫১২ পিক্সেলের PNG বানিয়ে রাখে
  if (!b.app) return;
  const p = await fetch(url + b.app); if (!p.ok) throw new Error(`আইকন আসেনি: HTTP ${p.status}`);
  mkdirSync(resolve(res, "drawable-nodpi"), { recursive: true });
  writeFileSync(resolve(res, "drawable-nodpi/brand_icon.png"), Buffer.from(await p.arrayBuffer()));
  for (const f of ["ic_launcher", "ic_launcher_round"]) writeFileSync(resolve(res, `mipmap-anydpi-v26/${f}.xml`), `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@android:color/white"/>
    <foreground><inset android:drawable="@drawable/brand_icon" android:inset="22%"/></foreground>
</adaptive-icon>
`);
}
