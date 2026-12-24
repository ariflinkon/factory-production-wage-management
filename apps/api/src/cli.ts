import { db } from "./lib/db.ts";
const JOBS: Record<string, () => Promise<unknown>> = {
  seed: async () => (await import("./demo.ts")).seedDemo(),
  /** cli prices <file.json>: দামের ছক এক ফাইল থেকে বসানো (কোডে কোনো দাম নেই) */
  prices: async () => (await import("./lib/plans.ts")).savePrices(JSON.parse(await (await import("node:fs/promises")).readFile(process.argv[3]!, "utf8")).rows, "cli", true),
  reconcile: async () => (await import("./lib/jobs.ts")).reconcile(),
  retention: async () => (await import("./lib/jobs.ts")).retention(),
  /** backup ফেরানোর পর: backup-এর পরে মোছা মানুষ ও কারখানা আবার মোছা */
  "erase-again": async () => (await import("./lib/jobs.ts")).retention(),
  watch: async () => (await import("./lib/jobs.ts")).watch(),
  cleanup: async () => (await import("./lib/jobs.ts")).cleanup(),
  daily: async () => (await import("./lib/jobs.ts")).daily(),
};
const name = process.argv[2] ?? "", job = JOBS[name];
if (!job) { console.error("ব্যবহার: cli " + Object.keys(JOBS).join(" | ")); process.exit(2); }
try { console.log(JSON.stringify(await job(), null, 1) ?? "শেষ"); } catch (e) { console.error(String((e as Error).stack).slice(0, 1500)); process.exitCode = 1; }
await db.close(); process.exit();
