"use client";
import { useMemo } from "react";
import { getLang, n, t } from "@k/ui";
/** ফোনে রাখা তালিকা থেকে নাম খোঁজা; নেট ছাড়াও চলে */
export interface Lists { date: string; workers: any[]; teams: any[]; products: any[]; productSteps: { productId: string; stepId: string }[]; steps: any[]; last: any[]; lots: any[]; bundles: any[]; shifts: any[]; today: any[] }
export const stepsOf = (l: Lists, productId: string) => l.productSteps.filter((p) => p.productId === productId).map((p) => l.steps.find((s) => s.id === p.stepId)).filter(Boolean) as any[];
export function useNames(l: Lists | null) {
  return useMemo(() => {
    const m = (a: any[] = []) => new Map(a.map((x) => [x.id, x]));
    const [w, p, s, tm, lot] = [m(l?.workers), m(l?.products), m(l?.steps), m(l?.teams), m(l?.lots)];
    return { worker: (id?: string | null) => (id ? (w.get(id) ?? null) : null), product: (id?: string | null) => (id ? (p.get(id) ?? null) : null), step: (id?: string | null) => (id ? (s.get(id) ?? null) : null), team: (id?: string | null) => (id ? (tm.get(id) ?? null) : null), lot: (id?: string | null) => (id ? (lot.get(id) ?? null) : null) };
  }, [l]);
}
/** শ্রমিক × ধাপ ছকের এক ঘর: "১০০", "১০০/২" (বাতিল), "১০০/২/৩" (মেরামত) */
export const cellHint = () => t("১০০, বা ১০০/২ (২ বাতিল), বা ১০০/২/৩ (৩ মেরামত)", "100, or 100/2 (2 rejected), or 100/2/3 (3 to repair)");
export const pieces = (v: number, unit: string) => `${n(v)} ${unit}`;
export const isBn = () => getLang() === "bn";
