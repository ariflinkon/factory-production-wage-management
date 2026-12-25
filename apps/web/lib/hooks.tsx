"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Failed, Loading, toast } from "@k/ui";
import { ApiError, fail, get, offline } from "./api";
export interface Q<T> { data: T | undefined; error: ApiError | null; loading: boolean; reload: () => Promise<void> }
const cache = new Map<string, unknown>();
export const forget = () => cache.clear();
/** আগে দেখা পেজ সাথে সাথে খোলে, পেছনে নতুন করে আনে */
export function useGet<T = any>(path: string | null, load: (p: string) => Promise<T> = get): Q<T> {
  const [s, set] = useState<{ path: string | null; data?: T; error: ApiError | null; loading: boolean }>({ path, data: path ? (cache.get(path) as T) : undefined, error: null, loading: !!path }), live = useRef(path); live.current = path;
  const reload = useCallback(async () => {
    if (!path) return;
    try { const data = await load(path); cache.set(path, data); if (live.current === path) set({ path, data, error: null, loading: false }); }
    catch (e) { if (live.current === path) set({ path, data: cache.get(path) as T, error: e instanceof ApiError ? e : new ApiError(500, "SERVER", ""), loading: false }); }
  }, [path]);  
  useEffect(() => { set({ path, data: path ? (cache.get(path) as T) : undefined, error: null, loading: !!path }); void reload(); }, [reload, path]);
  return s.path === path ? { data: s.data, error: s.error, loading: s.loading, reload } : { data: path ? (cache.get(path) as T) : undefined, error: null, loading: true, reload };
}
/** প্রতি পেজের চার অবস্থা: লোড, ভুল, অফলাইন, আর খালি (পেজ নিজে দেখায়) */
export function Show<T>({ q, children }: { q: Q<T>; children: (d: T) => ReactNode }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) return <Failed offline={offline(q.error)} message={offline(q.error) ? undefined : q.error.message} retry={() => void q.reload()} />;
  return <Loading />;
}
export function useBusy() {
  const [busy, set] = useState<string | null>(null);
  const run = useCallback(async (key: string, fn: () => Promise<unknown>, ok?: string) => { set(key); try { await fn(); if (ok) toast(ok); return true; } catch (e) { fail(e); return false; } finally { set(null); } }, []);
  return { busy, run };
}
export interface Me { me: { id: string; name: string; role: string; client: string; teamIds: string[]; perms: string[]; support: boolean }; factory: { id: string; name: string; kind: string; mode: "simple" | "full"; modules: string[]; setupStep: number; isDemo: boolean; logo: boolean; locale: string }; package: { kind: string; blocked: boolean; trial: boolean; state: string; endsAt: string; daysLeft: number; workerLimit: number | null; features: string[]; plansUrl?: string; appUrl?: string }; brand: Brand; support: { whatsapp: string | null }; settings: { weekStart: number; weekly: number[]; vatOn?: boolean; vatBp?: number }; unread: number; ask: any; announcements: any[]; ai?: boolean }
export interface Brand { name: string; nameEn: string; title?: string; titleEn?: string; color: string; accent?: string; letters?: { family: string; file: string; range: string }[]; logoLight: string | null; logoDark: string | null; icon: string | null; favicon: string | null; app?: string | null }
export const MeCtx = createContext<{ me: Me; reload: () => Promise<void> } | null>(null);
export const useMe = () => { const c = useContext(MeCtx); if (!c) throw new Error("me"); return c; };
export const useCan = () => { const { me } = useMe(); return (p: string) => me.me.perms.includes(p); };
/** ?id= দিয়ে পাতা: static build-এ dynamic route লাগে না */
export function useParam(name: string): string | null {
  const [v, set] = useState<string | null>(null);
  useEffect(() => { const f = () => set(new URLSearchParams(location.search).get(name) ?? ""); f(); window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); }, [name]);
  return v;
}
export const todayDhaka = () => new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);
