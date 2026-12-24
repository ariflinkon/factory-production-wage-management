import { cors } from "hono/cors";
import { api, onError } from "./lib/http.ts";
import { config } from "./lib/config.ts";
api.use("/api/*", cors({ origin: (o) => (config.appOrigins.includes(o) ? o : null), allowHeaders: ["authorization", "content-type", "x-device", "x-app-version", "x-k"], allowMethods: ["GET", "POST", "PUT", "DELETE"], maxAge: 86_400 }));
api.use("*", async (c, next) => { if (Number(c.req.header("content-length") ?? 0) > 12_000_000) return c.json({ error: { code: "TOO_BIG", message: "ফাইলটি বড়। ছোট ফাইল দিন।", message_en: "Too large." } }, 413); await next(); c.header("X-Content-Type-Options", "nosniff"); c.header("Referrer-Policy", "no-referrer"); });
await import("./routes/auth.ts"); await import("./routes/master.ts"); await import("./routes/workers.ts"); await import("./routes/attendance.ts"); await import("./routes/work.ts"); await import("./routes/wage.ts");
await import("./routes/docs.ts"); await import("./routes/public.ts"); await import("./routes/importer.ts"); await import("./routes/overview.ts"); await import("./routes/hub.ts"); await import("./routes/account.ts"); await import("./routes/admin.ts"); await import("./routes/demo.ts");
api.onError((e, c) => onError(e, c) as any);
export { api, config };
