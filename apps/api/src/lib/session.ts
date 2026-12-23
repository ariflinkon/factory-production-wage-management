import type { Context } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { config } from "./config.ts";
import { db } from "./db.ts";
import { hash, token } from "./crypto.ts";

const secure = config.appUrl.startsWith("https");
export const cookie = (c: Context, name: string, value: string, maxAge: number, sameSite: "Strict" | "Lax" = "Strict") =>
  value ? setCookie(c, name, value, { httpOnly: true, secure, sameSite, path: "/", maxAge }) : deleteCookie(c, name, { path: "/", secure });
export async function newSession(o: { factoryId?: string | null; memberId?: string | null; ownerId?: string | null; client: "web" | "app"; kind?: string; deviceId?: string | null; days?: number; userAgent?: string }) {
  const t = token();
  const s = await db.platform.session.create({ data: { factoryId: o.factoryId, memberId: o.memberId, ownerId: o.ownerId, client: o.client, kind: o.kind ?? "member", deviceId: o.deviceId, tokenHash: hash(t), expiresAt: new Date(Date.now() + (o.days ?? 30) * 86_400_000), userAgent: o.userAgent?.slice(0, 160) } });
  return { token: t, id: s.id };
}
export async function ticket(kind: string, data: object, minutes: number) {
  const code = token(24);
  await db.platform.loginTicket.create({ data: { codeHash: hash(code), kind, data, expiresAt: new Date(Date.now() + minutes * 60_000) } });
  return code;
}
export async function useTicket(kind: string, code: string): Promise<any | null> {
  const r = await db.platform.loginTicket.updateManyAndReturn({ where: { codeHash: hash(code), kind, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
  return r[0]?.data ?? null;
}
