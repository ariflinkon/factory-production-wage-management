"use client";
import { useEffect, useState } from "react";
import { toast, t, n } from "@k/ui";
import { ApiError, call, get } from "./api";
import { store, type Entry } from "./store";
/** "ফোনে আছে" → "পাঠানো হয়েছে" → "যাচাই দরকার"। কোনো এন্ট্রি চুপচাপ বাদ যায় না। */
let list: Entry[] = [], busy = false, me = "", online = true, stopped: string | null = null; const heard = new Set<() => void>();
const tell = () => heard.forEach((f) => f());
export const outbox = {
  entries: () => list, waiting: () => list.filter((e) => e.state === "phone").length, online: () => online, stopped: () => stopped,
  async start(member: string) { me = member; list = await store().all(); const old = list.filter((e) => e.state === "sent" && Date.now() - e.at > 3 * 86_400_000); if (old.length) { await store().remove(old.map((e) => e.id)); list = list.filter((e) => !old.includes(e)); } online = navigator.onLine; tell(); void flush(); },
  /** আগে ফোনে লেখা, তারপর পাঠানো: মাঝপথে বিদ্যুৎ বা নেট গেলেও থাকে */
  async add(kind: Entry["kind"], data: Record<string, any>, label: string) { const e: Entry = { id: data.id ?? crypto.randomUUID(), kind, data, deviceAt: new Date().toISOString(), state: "phone", who: me, label, at: Date.now() }; await store().put(e); list = [...list, e]; tell(); await flush(); return list.find((x) => x.id === e.id)!; },
  async dismiss(id: string) { const e = list.find((x) => x.id === id); if (!e || e.state === "phone") return; await store().remove([id]); list = list.filter((x) => x.id !== id); tell(); },
  flush: () => flush(),
};
let more = false;
async function flush() {
  // আরেকজনের লেখা এন্ট্রি তার নামেই যাবে, তাই শুধু নিজেরগুলো
  const mine = list.filter((e) => e.state === "phone" && e.who === me);
  if (busy) { more = true; return; }
  if (!mine.length || !me) return;
  busy = true; more = false; tell(); let ok = false;
  try {
    for (let i = 0; i < mine.length; i += 100) {
      const part = mine.slice(i, i + 100);
      const r = await call("POST", "/api/sync", { now: new Date().toISOString(), pending: list.filter((e) => e.state === "phone").length, items: part.map(({ id, kind, data, deviceAt }) => ({ id, kind, data, deviceAt })) });
      online = true; ok = true; stopped = null; let review = 0;
      for (const x of r.results) { const e = part.find((p) => p.id === x.id); if (!e || !x.ok) continue; const next: Entry = { ...e, state: x.status === "review" ? "review" : "sent", why: x.error?.message }; if (x.status === "review") review++; await store().put(next); list = list.map((y) => (y.id === next.id ? next : y)); }
      if (review) toast(t(`${n(review)}টি এন্ট্রি যাচাই দরকার।`, `${review} entries need review.`), true);
    }
  } catch (e) { if (e instanceof ApiError && e.code === "OFFLINE") online = false; else if (e instanceof ApiError) { stopped = e.message; } }
  finally { busy = false; tell(); }
  // পাঠানোর মাঝখানে লেখা এন্ট্রি সাথে সাথে আরেকবারে যায়
  if (ok && more) await flush();
}
export function useOutbox() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((v) => v + 1), up = () => { online = true; tell(); void flush(); }, down = () => { online = false; tell(); };
    heard.add(f); window.addEventListener("online", up); window.addEventListener("offline", down); const i = setInterval(() => void flush(), 30_000);
    return () => { heard.delete(f); window.removeEventListener("online", up); window.removeEventListener("offline", down); clearInterval(i); };
  }, []);
  return { entries: list, waiting: list.filter((e) => e.state === "phone").length, online, busy, stopped };
}
/** কাজ ও হাজিরার জন্য দরকারি তালিকা; নেট না থাকলে শেষ কপি */
export async function offlineData(): Promise<any> {
  try { const d = await get("/api/offline"); await store().keep("lists", d); return d; }
  catch (e) { const d = e instanceof ApiError && e.code === "OFFLINE" ? await store().kept("lists") : null; if (d) { online = false; tell(); return d; } throw e; }
}
