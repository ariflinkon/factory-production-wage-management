"use client";
import { useMemo } from "react";
import { useGet } from "./hooks";
/** পণ্য, ধাপ ও শ্রমিকের নাম এক জায়গা থেকে */
export function useLists() {
  const w = useGet<any[]>("/api/workers?all=1"), p = useGet<any[]>("/api/products"), s = useGet<any[]>("/api/steps"), tm = useGet<any[]>("/api/teams");
  return useMemo(() => {
    const f = (l: any[] | undefined) => { const m = new Map((l ?? []).map((x) => [x.id, x])); return (id?: string | null) => (id ? m.get(id) : undefined); };
    return { workers: w.data ?? [], products: p.data ?? [], steps: s.data ?? [], teams: tm.data ?? [], worker: f(w.data), product: f(p.data), step: f(s.data), team: f(tm.data), ready: !!(w.data && p.data && s.data && tm.data), error: w.error ?? p.error ?? s.error ?? tm.error, reload: () => Promise.all([w.reload(), p.reload(), s.reload(), tm.reload()]) };
  }, [w, p, s, tm]);
}
