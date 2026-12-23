import { execFileSync } from "node:child_process";
export default function () { execFileSync("node", ["../../scripts/db-setup.mjs"], { stdio: "pipe", env: { ...process.env, TEST_DB: "1" } }); }
