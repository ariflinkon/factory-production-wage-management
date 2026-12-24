import { createServer } from "node:http";
import { expect, it } from "vitest";
import { alert, report } from "../src/lib/http.ts";
it("ভুলের রিপোর্টে ধরন ও route যায়, বার্তার ভেতরের মান নয়", async () => {
  const got: string[] = [], s = createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { got.push(q.url + "\n" + b); r.end("{}"); }); });
  await new Promise<void>((ok) => s.listen(4996, ok)); process.env.SENTRY_DSN = "http://abc123@localhost:4996/42";
  report(Object.assign(new TypeError("01711111111 রহিমা"), { code: "P2002" }), "/api/workers"); alert("backup_late", { hours: 30 });
  for (let i = 0; i < 50 && got.length < 2; i++) await new Promise((ok) => setTimeout(ok, 20));
  delete process.env.SENTRY_DSN; s.close(); const all = got.join("\n");
  expect(got.length).toBe(2); expect(all).toContain("/api/42/envelope/"); expect(all).toContain("TypeError"); expect(all).toContain("P2002"); expect(all).toContain("backup_late");
  expect(all).not.toMatch(/01711111111|রহিমা/);
});
