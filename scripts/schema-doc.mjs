// packages/db/prisma/schema.prisma থেকে docs/SCHEMA.md বানায়: node scripts/schema-doc.mjs
import { readFile, writeFile } from "node:fs/promises";
const src = await readFile(new URL("../packages/db/prisma/schema.prisma", import.meta.url), "utf8");
const models = [...src.matchAll(/^model (\w+) \{\n([\s\S]*?)^\}/gm)].map(([, name, body]) => ({ name, fields: [...body.matchAll(/^ {2}(\w+)\s+(\w+)(\?|\[\])?/gm)].map(([, f, type, mark]) => ({ f, type, mark: mark ?? "" })) }));
const names = new Set(models.map((m) => m.name)), tenant = (m) => m.fields.some((x) => x.f === "factoryId");
// xxxId ঘর কোন টেবিলকে দেখায়; নামে না মিললে এই তালিকা
const ALIAS = { owner: "OwnerAccount", price: "PriceRow", run: "WageRun", entry: "WorkEntry", account: "CashAccount", process: "ProductProcess", correct: null };
const target = (f) => { const b = f.replace(/Id$/, ""); if (b === f || b === "factory") return null; if (b in ALIAS) return names.has(ALIAS[b]) ? ALIAS[b] : null; const n = b[0].toUpperCase() + b.slice(1); if (names.has(n)) return n; for (const m of names) if (b.toLowerCase().endsWith(m.toLowerCase()) && m.length > 3) return m; return null; };
const GROUPS = [
  ["প্ল্যাটফর্ম ও প্রবেশ", (m) => /^(Factory|OwnerAccount|Subscription|PriceRow|Coupon|Platform|LawVersion|MinimumWage|Announcement|SupportAccess|Session|Device|LoginTicket|PublicLink|RateLimit|SiteEvent)/.test(m.name)],
  ["মানুষ, হাজিরা ও ছুটি", (m) => /^(Member|Unit|Team|Shift|Worker|WageStructure|Attendance|Holiday|Leave|Transfer|Idle|Fitness|Accident|Import)/.test(m.name)],
  ["মজুরি ও ledger", (m) => /^(WorkEntry|WorkShare|Rate|Wage|Advance|Loan|Ledger|Payment|Dispute|Slip|Bonus|Fine|Deduction|Settlement|PfE|Pf|Slab)/.test(m.name)],
  ["টাকা ও বিক্রি", (m) => /^(Cash|Expense|Cheque|Party|Delivery|Invoice|Bill|Quote|Costing|Period|Day|Month|Sales|Receipt|Return|Challan)/.test(m.name)],
  ["উৎপাদন ও মাল", () => true],
];
const left = new Set(models), out = [];
for (const [title, is] of GROUPS) { const list = [...left].filter(is); for (const m of list) left.delete(m); out.push([title, list]); }
const line = (m) => `| ${m.name} | ${m.fields.filter((x) => !["id", "createdAt", "factoryId"].includes(x.f)).map((x) => x.f).join(", ")} |`;
const draw = (list) => { const inside = new Set(list.map((m) => m.name)); const l = list.flatMap((m) => m.fields.map((x) => [m.name, target(x.f), x.f])).filter(([a, b]) => b && inside.has(b) && a !== b); return l.length ? "```mermaid\nerDiagram\n" + [...new Set(l.map(([a, b, f]) => `  ${b} ||--o{ ${a} : ${f}`))].join("\n") + "\n```\n" : ""; };
await writeFile(new URL("../docs/SCHEMA.md", import.meta.url), `# Database

\`node scripts/schema-doc.mjs\` দিয়ে \`schema.prisma\` থেকে বানানো; হাতে বদলাবেন না। মোট ${models.length}টি টেবিল, তার ${models.filter(tenant).length}টিতে \`factoryId\`।

- \`factoryId\` আছে এমন কারখানার টেবিলে Row Level Security চালু; app-এর user অন্য কারখানার সারি পায় না, ভুল query লিখলেও। Policy: \`packages/db/prisma/migrations\`, পাহারা: \`rls.test.ts\`।
- \`LedgerEntry\`, \`StockMove\`, \`WorkEntry\` শুধু যোগ হয়। বদল ও মোছা trigger দিয়ে বন্ধ; ভুল হলে \`correctsId\`-সহ নতুন সারি।
- টাকা পয়সায়, রেট ৳-এর ১/১০,০০০-এ (\`…E4\`), পরিমাণ ১/১,০০০-এ (\`…M\`), সবই পূর্ণ সংখ্যা। \`…Enc\` ঘর encrypted।

${out.filter(([, l]) => l.length).map(([t, l]) => `## ${t}\n\n${draw(l)}\n| টেবিল | ঘর |\n|---|---|\n${l.map(line).join("\n")}\n`).join("\n")}`);
console.log(out.map(([t, l]) => `${t}: ${l.length}: ${l.map((m) => m.name).join(" ")}`).join("\n"));
