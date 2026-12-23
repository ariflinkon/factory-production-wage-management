import { randomUUID } from "node:crypto";
import { api } from "../src/app.ts";
import { db } from "../src/lib/db.ts";
import { createFactory } from "../src/lib/setup.ts";
import { newSession } from "../src/lib/session.ts";
import { hash, hashPin, token } from "../src/lib/crypto.ts";
import { taka, rate4, qty, addDays, dhaka } from "@k/core";
export { taka, rate4, qty, addDays, api, db, randomUUID as uuid };
export const today = dhaka(Date.now()).date;
export const ago = (n: number) => addDays(today, -n);
export interface Caller { (method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<{ status: number; body: any; raw: Response }>; memberId: string; deviceId?: string }
export function caller(t: string, client: "web" | "app", memberId = "", deviceId?: string): Caller {
  const f = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const raw = await api.request(path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "Content-Type": "application/json", ...(client === "web" ? { cookie: `ks=${t}`, "x-k": "1" } : { authorization: `Bearer ${t}` }), ...headers } });
    const text = await raw.clone().text(); let j: any = text; try { j = JSON.parse(text); } catch { /* PDF বা Excel */ }
    return { status: raw.status, body: j, raw };
  };
  return Object.assign(f, { memberId, deviceId });
}
export async function ok(p: Promise<{ status: number; body: any }>) { const r = await p; if (r.status !== 200) throw new Error(`${r.status} ${JSON.stringify(r.body).slice(0, 500)}`); return r.body; }
let n = 1000;
export async function factory(o: { pack?: string; endsInDays?: number; kind?: string; startedDaysAgo?: number; workerLimit?: number } = {}) {
  const ext = String(++n) + Math.floor(Math.random() * 1e6);
  const owner = await db.platform.ownerAccount.create({ data: { externalId: ext, name: "মালিক" } });
  const f = await createFactory({ ownerExternalId: ext, owner, name: "টেস্ট কারখানা", kind: o.kind ?? "sewing" });
  const day = 86_400_000;
  await db.platform.subscription.create({ data: { factoryId: f.id, source: "manual", package: "both", trial: false, workerLimit: o.workerLimit ?? 150, startsAt: new Date(Date.now() - (o.startedDaysAgo ?? 15) * day), endsAt: new Date(Date.now() + (o.endsInDays ?? 15) * day) } });
  const ownerMember = await db.tenant(f.id, (tx) => tx.member.findFirstOrThrow({ where: { role: "owner" } }));
  const as = async (role: string, client: "web" | "app" = "web", over: any = {}): Promise<Caller> => {
    const m = role === "owner" ? ownerMember : await db.tenant(f.id, async (tx) => tx.member.create({ data: { name: role, role, pinHash: await hashPin("246813"), ...over } as any }));
    const secret = token();
    const d = client === "app" || role !== "owner" ? await db.platform.device.create({ data: { factoryId: f.id, name: "ফোন", client, secretHash: hash(secret), memberIds: [m.id] } }) : null;
    const s = await newSession({ factoryId: f.id, memberId: m.id, client, deviceId: d?.id });
    return Object.assign(caller(s.token, client, m.id, d?.id), { secret });
  };
  const own = await as("owner");
  const products = await ok(own("GET", "/api/products")), steps = await ok(own("GET", "/api/steps"));
  const step = (name: string) => steps.find((s: any) => s.name === name).id as string;
  const product = products[0].id as string;
  // তালিকা আনতে ওয়েব লাগে, তাই চাওয়া প্যাকেজ বসে শেষে
  if (o.pack) await db.platform.subscription.update({ where: { factoryId: f.id }, data: { package: o.pack } });
  return {
    id: f.id, owner: own, as, product, step, products, ext,
    worker: (name: string, over: object = {}) => ok(own("POST", "/api/workers", { name, joinDate: ago(400), ...over })),
    rate: (stepName: string, r: string, from = ago(300), over: object = {}) => ok(own("POST", "/api/rates", { productId: product, stepId: step(stepName), from, rateE4: rate4(r), ...over })),
    work: (workerId: string, stepName: string, date: string, pieces: number, over: object = {}, who: Caller = own) => who("POST", "/api/work", { id: randomUUID(), workerId, productId: product, stepId: step(stepName), date, goodM: qty(pieces), confirm: true, ...over }),
    run: (from: string, to: string, cycle = "weekly", over: object = {}) => ok(own("POST", "/api/runs", { cycle, from, to, ...over })),
    slip: async (runId: string, workerId: string) => (await ok(own("GET", `/api/runs/${runId}`))).slips.find((s: any) => s.workerId === workerId),
    approve: async (runId: string) => { await ok(own("POST", `/api/runs/${runId}/move`, { to: "checked" })); await ok(own("POST", `/api/runs/${runId}/move`, { to: "approved" })); },
    lot: (pieces: number, over: object = {}) => db.tenant(f.id, (tx) => tx.lot.create({ data: { code: "L" + Math.floor(Math.random() * 1e8), productId: product, qtyM: qty(pieces), ...over } as any })),
    tx: <T,>(fn: Parameters<typeof db.tenant<T>>[1]) => db.tenant(f.id, fn),
  };
}
export type Factory = Awaited<ReturnType<typeof factory>>;
