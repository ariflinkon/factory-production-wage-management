/** অ্যাপের icon ও শুরুর পর্দা এক জায়গা থেকে আঁকে। অক্ষর বা রং বদলালে আবার চালান: pnpm icons */
import { rmSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
const here = resolve(import.meta.dirname, ".."), { chromium } = createRequire(resolve(here, "../../package.json"))("@playwright/test");
const font = createRequire(resolve(here, "../web/package.json")).resolve("@fontsource-variable/anek-bangla/files/anek-bangla-bengali-wght-normal.woff2");
const face = `@font-face{font-family:B;src:url(data:font/woff2;base64,${readFileSync(font).toString("base64")});font-weight:100 800}`;
const res = resolve(here, "android/app/src/main/res"), ios = resolve(here, "ios/App/App/Assets.xcassets");
const b = await chromium.launch(), page = await b.newPage();
/** size: ছবির মাপ, box: রঙিন ঘরের ভাগ, glyph: অক্ষরের ভাগ */
async function draw(path, w, h, { bg, box = 0, radius = 0, glyph }) {
  const s = Math.min(w, h);
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>${face}*{margin:0}body{width:${w}px;height:${h}px;display:grid;place-items:center;background:${bg ?? "transparent"}}div{width:${s * (box || 1)}px;height:${s * (box || 1)}px;border-radius:${radius * s}px;background:${box ? "#c2480a" : "transparent"};display:grid;place-items:center}svg{width:100%;height:100%;overflow:visible}text{font:700 ${100 * glyph}px B;fill:#fff}</style><div><svg viewBox="0 0 100 100"><text id="t">উ</text></svg></div>`);
  await page.evaluate(async () => { await document.fonts.load("700 20px B", "উ"); const t = document.getElementById("t"), r = t.getBBox(); const c = document.createElement("canvas").getContext("2d"); c.font = `700 ${getComputedStyle(t).fontSize} B`; const m = c.measureText("উ"); t.setAttribute("x", 50 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2); t.setAttribute("y", 50 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); void r; });
  await page.screenshot({ path, omitBackground: !bg });
}
const D = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(D)) {
  await draw(`${res}/mipmap-${d}/ic_launcher.png`, 48 * k, 48 * k, { box: 0.92, radius: 0.16, glyph: 0.72 });
  await draw(`${res}/mipmap-${d}/ic_launcher_round.png`, 48 * k, 48 * k, { box: 0.96, radius: 0.5, glyph: 0.62 });
  await draw(`${res}/mipmap-${d}/ic_launcher_foreground.png`, 108 * k, 108 * k, { glyph: 0.44 });
  await draw(`${res}/drawable-${d}/splash_mark.png`, 288 * k, 288 * k, { box: 0.4, radius: 0.06, glyph: 0.72 });
  for (const o of ["port", "land"]) rmSync(`${res}/drawable-${o}-${d}`, { recursive: true, force: true });
}
rmSync(`${res}/drawable/splash.png`, { force: true });
await draw(`${ios}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, 1024, { bg: "#c2480a", glyph: 0.68 });
for (const n of ["", "-1", "-2"]) await draw(`${ios}/Splash.imageset/splash-2732x2732${n}.png`, 2732, 2732, { bg: "#263340", box: 0.14, radius: 0.02, glyph: 0.72 });
await b.close();
