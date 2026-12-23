/** GeckoX-Business-Hub-এর online-tools চুক্তির ছোট নকল। টেস্ট ও local কাজে; signature আসলটির মতোই যাচাই হয়। */
import { createServer, type Server } from "node:http";
import { createHash, createHmac, randomBytes } from "node:crypto";
export interface FakeUser { id: number; name: string; admin?: boolean; access: Record<string, unknown> | null }
export class FakeHub {
  users = new Map<number, FakeUser>(); codes = new Map<string, { user: number; area: string }>(); current = 0; server?: Server;
  constructor(public secret = "test-secret", public tool = "geckox-karkhana", public back = "http://localhost:4000") {}
  access(pack: string, o: { trial?: boolean; workers?: number; startDaysAgo?: number; days?: number; status?: string } = {}) {
    const now = Math.floor(Date.now() / 1000), starts = now - (o.startDaysAgo ?? 0) * 86400;
    return { license: "LIC-" + pack, plan: `${pack}-${o.workers ?? 50}`, trial: !!o.trial, starts_at: starts, ends_at: starts + (o.days ?? 30) * 86400, active: true, plan_name: pack, status: o.status ?? "active", grace_until: null, entitlements: { package: pack, max_workers: o.workers ?? 50 } };
  }
  code(user: number, area = "app") { const c = randomBytes(12).toString("hex"); this.codes.set(c, { user, area }); return c; }
  private person(u: FakeUser) { return { id: u.id, name: u.name, email: `u${u.id}@example.com`, email_verified: true, phone: null, company: null, locale: "bn", admin: !!u.admin, two_factor: false }; }
  sign(direction: string, path: string, ts: string, body: string) { return createHmac("sha256", this.secret).update([direction, path, ts, createHash("sha256").update(body).digest("hex")].join("\n")).digest("hex"); }
  headers(path: string, body: string) { const ts = String(Math.floor(Date.now() / 1000)); return { "Content-Type": "application/json", "X-GX-Timestamp": ts, "X-GX-Signature": this.sign("site-to-tool", path, ts, body) }; }
  start(port = 4999) {
    this.server = createServer(async (q, r) => {
      const url = new URL(q.url!, "http://x"); let body = ""; for await (const c of q) body += c;
      const send = (s: number, v: unknown) => { r.writeHead(s, { "Content-Type": "application/json" }); r.end(JSON.stringify(v)); };
      const go = (to: string) => { r.writeHead(302, { Location: to }); r.end(); };
      if (q.method === "GET") {
        if (url.searchParams.has("user")) this.current = Number(url.searchParams.get("user"));
        if (url.pathname.endsWith("/open")) return go(`${this.back}/sso?code=${this.code(this.current, url.searchParams.get("area") ?? "app")}&state=${url.searchParams.get("state")}`);
        r.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); return r.end("<h1>GeckoX (নকল)</h1>");
      }
      const ts = String(q.headers["x-gx-timestamp"]);
      if (q.headers["x-gx-signature"] !== this.sign("tool-to-site", url.pathname, ts, body) || Math.abs(Date.now() / 1000 - Number(ts)) > 60) return send(401, {});
      const d = JSON.parse(body || "{}");
      if (url.pathname.endsWith("/session")) { const c = this.codes.get(d.code); this.codes.delete(d.code); if (!c) return send(404, {}); const u = this.users.get(c.user)!; return send(200, { area: c.area, user: this.person(u), access: u.access }); }
      if (url.pathname.endsWith("/access")) { const u = this.users.get(d.user); return u ? send(200, { access: u.access, admin: !!u.admin }) : send(404, {}); }
      send(404, {});
    }).listen(port);
  }
  stop() { this.server?.close(); this.server?.closeAllConnections(); }
}
