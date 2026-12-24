// তিনটি টেস্টের JSON ফল থেকে docs/test-report/README.md: node scripts/test-report.mjs <core.json> <api.json> <e2e.json>
import { copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
const [core, api, e2e] = await Promise.all(process.argv.slice(2, 5).map(async (f) => JSON.parse(await readFile(f, "utf8"))));
const out = new URL("../docs/test-report/", import.meta.url), spec = await readFile(new URL("../docs/SPEC.md", import.meta.url), "utf8");
const unit = (j, where) => j.testResults.flatMap((f) => f.assertionResults.map((a) => ({ where, title: a.title, ok: a.status === "passed", shots: [] })));
const walk = (s) => [...(s.specs ?? []), ...(s.suites ?? []).flatMap(walk)];
const all = [...unit(core, "হিসাব"), ...unit(api, "API ও database"), ...e2e.suites.flatMap(walk).map((s) => ({ where: "ব্রাউজার", title: s.title, ok: s.ok, shots: s.tests[0].results.at(-1).attachments.filter((a) => a.contentType === "image/png").map((a) => a.path) }))];
const bn = (v) => String(v).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]), nums = (t) => [...t.matchAll(/T(\d\d)/g)].map((m) => +m[1]).concat(/^২৮\./.test(t) ? [28] : []);
const want = new Map([...spec.slice(spec.indexOf("# ১৭.")).split("# ১৮.")[0].matchAll(/^(\d+)\. (.+)$/gm)].map((m) => [+m[1], m[2]]));
await rm(new URL("screens/", out), { recursive: true, force: true }); await mkdir(new URL("screens/", out), { recursive: true });
let k = 0; for (const t of all) { t.files = []; for (const s of t.shots) { if ((await stat(s)).size < 6000) continue; /* PDF-এর খালি জানালা */ const f = `screens/${String(++k).padStart(2, "0")}.png`; await copyFile(s, new URL(f, out)); t.files.push(f); } }
const rows = [...want].map(([n, text]) => { const l = all.filter((t) => nums(t.title).includes(n)); return { n, text, l, ok: l.length > 0 && l.every((t) => t.ok) }; });
const good = rows.filter((r) => r.ok).length;
await writeFile(new URL("README.md", out), `# ৩৭টি টেস্টের ফল

চালানো: ${new Date().toISOString().slice(0, 10)}। **৩৭টির ${bn(good)}টি পাস।** বাড়তিসহ মোট ${bn(all.length)}টি টেস্ট, পাস ${bn(all.filter((t) => t.ok).length)}টি।

\`scripts/test-report.mjs\` টেস্টের আসল ফল পড়ে এই পাতা বানায়। হাতে লেখা নয়।

| নং | কী | কোথায় পরীক্ষা | ফল |
|---|---|---|---|
${rows.map((r) => `| ${bn(r.n)} | ${r.text.replaceAll("|", "\\|")} | ${[...new Set(r.l.map((t) => t.where))].join(", ") || "নেই"}${r.l.flatMap((t) => t.files).map((f, i) => ` [ছবি ${bn(i + 1)}](${f})`).join("")} | ${r.ok ? "পাস" : "**ব্যর্থ**"} |`).join("\n")}

টেস্ট ৩০-এর আসল কাগজ: [যুক্তাক্ষর PDF](files/conjuncts.pdf), [৫৮mm](files/conjuncts-58mm.png), [৮০mm ছবি](files/slip-size-80-as-png.png), [A4 স্লিপ](files/slip-size-a4.pdf), [A5](files/slip-size-a5.pdf), [৫৮mm স্লিপ](files/slip-size-58.pdf)।

## ব্রাউজারের টেস্টের শেষ পর্দা
${all.filter((t) => t.files.length).map((t) => `\n### ${t.title}\n${t.files.map((f) => `<img src="${f}" width="420">`).join(" ")}`).join("\n")}

## বাড়তি টেস্ট
${all.filter((t) => !nums(t.title).length).map((t) => `- ${t.ok ? "পাস" : "**ব্যর্থ**"}: ${t.title}`).join("\n")}
`);
console.log(`${good}/${want.size}`, rows.filter((r) => !r.ok).map((r) => r.n), all.length);
