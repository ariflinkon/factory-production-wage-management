"use client";
import { ask, getLang, t, toast } from "@k/ui";
import { isApp, saveFileOnPhone, secure } from "./native";

/** অ্যাপে আলাদা API ঠিকানা ও Bearer token; ওয়েবে একই ঠিকানা ও httpOnly cookie */
export const APP = process.env.NEXT_PUBLIC_CLIENT === "app";
/** সার্ভার ছাড়া, দর্শকের ব্রাউজারেই চলা ডেমো */
export const DEMO = process.env.NEXT_PUBLIC_DEMO === "1";
export let BASE = APP ? (process.env.NEXT_PUBLIC_API_URL ?? "") : "";
/** ঠিকানা ছাড়া বানানো পরীক্ষার APK-তে প্রথমবার মানুষ ঠিকানা দেয়; প্রকাশের build-এ ঠিকানা বাঁধা */
export const ASKS_SERVER = APP && !BASE;
export function loadServer() { if (ASKS_SERVER) BASE = localStorage.getItem("server") ?? ""; return !APP || !!BASE; }
export async function connectServer(address: string) {
  const u = "https://" + address.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const r = await fetch(u + "/api/brand", { credentials: "omit", signal: AbortSignal.timeout(15_000) }); if (!r.ok || !(await r.json()).color) throw new Error("server");
  localStorage.setItem("server", u); BASE = u;
}
export function forgetServer() { localStorage.removeItem("server"); location.replace("/"); }
export const VERSION = process.env.NEXT_PUBLIC_VERSION ?? "1.0.0";
export class ApiError extends Error { constructor(public status: number, public code: string, message: string, public data?: any) { super(message); } }
export const offline = (e: unknown) => e instanceof ApiError && e.code === "OFFLINE";
let auth: { token?: string | null; device?: string | null } = {};
export const session = {
  async load() { if (APP) auth = { token: await secure.get("token"), device: await secure.get("device") }; },
  async set(v: { token?: string | null; device?: string | null }) { auth = { ...auth, ...v }; if (APP) for (const [k, x] of Object.entries(v)) await (x ? secure.set(k, x) : secure.remove(k)); },
  get: () => auth,
};
let onOut: ((e: ApiError) => void) | null = null;
export const whenSignedOut = (f: (e: ApiError) => void) => { onOut = f; };
export async function raw(method: string, path: string, body?: unknown, timeout = 60_000): Promise<Response> {
  const h: Record<string, string> = { "x-app-version": VERSION };
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (APP) { if (auth.token) h.Authorization = `Bearer ${auth.token}`; if (auth.device) h["x-device"] = auth.device; } else h["x-k"] = "1";
  let r: Response;
  const text = body === undefined ? undefined : JSON.stringify(body);
  try { r = DEMO ? await (await import("./demo")).demoFetch(path, { method, headers: h, body: text }) : await fetch(BASE + path, { method, headers: h, body: text, credentials: APP ? "omit" : "same-origin", signal: AbortSignal.timeout(timeout) }); }
  catch { throw new ApiError(0, "OFFLINE", t("নেট নেই বা সার্ভার সাড়া দিচ্ছে না। একটু পর আবার চেষ্টা করুন।", "No connection. Try again shortly.")); }
  if (!r.ok) {
    const j = await r.json().catch(() => null), e = new ApiError(r.status, j?.error?.code ?? "SERVER", (getLang() === "en" ? j?.error?.message_en : j?.error?.message) ?? t("সার্ভারে সমস্যা হয়েছে। একটু পর আবার চেষ্টা করুন।", "Something went wrong. Try again shortly."), j?.error?.data);
    if (r.status === 401 && ["SIGN_IN", "DEVICE_REVOKED", "MEMBER_OFF"].includes(e.code)) onOut?.(e);
    throw e;
  }
  return r;
}
export const call = async <T = any>(method: string, path: string, body?: unknown): Promise<T> => (await raw(method, path, body)).json();
export const get = <T = any>(path: string) => call<T>("GET", path);
/** সার্ভার "নিশ্চিত?" চাইলে মানুষকে জিজ্ঞেস করে আবার পাঠায় */
export async function send<T = any>(method: string, path: string, body: any = {}, style: "flag" | "codes" = "flag"): Promise<T> {
  try { return await call<T>(method, path, body); }
  catch (e) {
    if (!(e instanceof ApiError) || e.code !== "CONFIRM") throw e;
    const list = (e.data?.confirm ?? []) as any[];
    const text = style === "codes" ? list.map((w) => (getLang() === "en" ? w.en : w.bn)).join(" ") : e.message;
    if (!(await ask(t("দেখে নিশ্চিত করুন", "Please check"), text, t("ঠিক আছে, সেভ করুন", "Save anyway")))) throw new ApiError(0, "CANCELLED", "");
    return send<T>(method, path, { ...body, confirm: style === "codes" ? [...(body.confirm ?? []), ...list.map((w) => w.code)] : true }, style);
  }
}
export const fail = (e: unknown) => { if (e instanceof ApiError) { if (e.code !== "CANCELLED") toast(e.message, true); } else { console.error((e as Error)?.name); toast(t("কাজটি হয়নি। আবার চেষ্টা করুন।", "That did not work. Try again."), true); } };
export const fields = (e: unknown): Record<string, string> => (e instanceof ApiError ? (e.data?.fields ?? {}) : {});

/** ---------- ফাইল: ওয়েবে নতুন ট্যাব বা নামানো, অ্যাপে share sheet ---------- */
export async function openFile(path: string, name: string, body?: unknown) {
  const tab = !isApp() && !APP && /pdf/.test(name) ? window.open("", "_blank") : null;
  try {
    const blob = await (await raw(body === undefined ? "GET" : "POST", path, body)).blob();
    if (isApp()) return await saveFileOnPhone(blob, name);
    const url = URL.createObjectURL(blob);
    if (tab) tab.location.href = url; else { const a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); }
    setTimeout(() => URL.revokeObjectURL(url), 120_000);
  } catch (e) { tab?.close(); throw e; }
}
export async function shareFile(path: string, name: string, text: string) {
  const blob = await (await raw("GET", path)).blob();
  if (isApp()) return saveFileOnPhone(blob, name, text);
  const f = new File([blob], name, { type: blob.type });
  if (!DEMO && navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], text }).catch(() => undefined);
  else await openFile(path, name);
}
export const openWhatsApp = (text: string, phone?: string | null) => window.open(`https://wa.me/${phone ? "88" + phone : ""}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
/** wa.me-তে শুধু ছোট বার্তা ও নিরাপদ লিংক */
export async function shareLink(kind: "slip" | "invoice" | "delivery" | "quotation", id: string, text: string, phone?: string | null) { const { url } = await call("POST", "/api/share", { kind, id }); openWhatsApp(`${text}\n${url}`, phone); }
