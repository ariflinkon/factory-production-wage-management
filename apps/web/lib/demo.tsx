"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Button, Field, Note, Pick, t, useLang } from "@k/ui";
import { ROLE, word } from "./words";
/** ব্রাউজারের ভেতরের ডেমো: API ও database একটি worker-এ চলে (apps/demo)। সার্ভার নেই, তাই লেখা কিছু বাইরে যায় না। */
type Kind = { kind: string; name: string };
const ROOT = process.env.NEXT_PUBLIC_ROOT ?? "";
let worker: Worker | null = null, id = 0, seen: { part: number; kinds?: Kind[]; broken?: boolean } = { part: 0 };
const wait = new Map<number, (r: Response) => void>(), heard = new Set<() => void>();
const say = (v: Partial<typeof seen>) => { seen = { ...seen, ...v }; heard.forEach((f) => f()); };
function run() {
  if (worker) return worker;
  worker = new Worker(`${ROOT}/demo/worker.js?v=${process.env.NEXT_PUBLIC_DEMO_V ?? ""}`, { type: "module" });
  worker.onerror = () => say({ broken: true });
  worker.onmessage = ({ data: d }) => {
    if (d.id) { wait.get(d.id)?.(new Response(d.status === 204 ? null : d.body, { status: d.status, headers: d.type ? { "Content-Type": d.type } : {} })); wait.delete(d.id); }
    else if (d.ready) say({ part: 1, kinds: d.ready }); else if (d.broken) say({ broken: true }); else say({ part: d.part });
  };
  return worker;
}
export const demoFetch = (path: string, o: { method: string; headers: Record<string, string>; body?: string }) => new Promise<Response>((ok) => { const n = ++id; wait.set(n, ok); run().postMessage({ id: n, path, ...o }); });
const enter = (kind: string, role: string) => demoFetch("/api/demo", { method: "POST", headers: { "Content-Type": "application/json", "x-k": "1" }, body: JSON.stringify({ kind, role }) });
const mine = () => { try { return JSON.parse(sessionStorage.getItem("demo") ?? "null") as { kind: string; role: string } | null; } catch { return null; } };
export function leaveDemo() { sessionStorage.removeItem("demo"); location.href = ROOT + "/"; }
export const BUY = process.env.NEXT_PUBLIC_BUY_URL ?? "https://geckox.net/factory-production-wages#pricing";

export function DemoGate({ children, top }: { children: ReactNode; top: ReactNode }) {
  useLang();
  const [, tick] = useState(0), [kind, setKind] = useState("sewing"), [role, setRole] = useState("owner"), [want, setWant] = useState(false), [inside, setInside] = useState(false);
  useEffect(() => { const f = () => tick((v) => v + 1), m = mine(); heard.add(f); if (m) { setKind(m.kind); setRole(m.role); setWant(true); } run(); return () => { heard.delete(f); }; }, []);
  const ready = !!seen.kinds;
  useEffect(() => { if (!want || !ready || inside) return; void enter(kind, role).then((r) => { if (!r.ok) return say({ broken: true }); sessionStorage.setItem("demo", JSON.stringify({ kind, role })); setInside(true); }); }, [want, ready]);
  if (inside) return children;
  const names: Record<string, string> = { sewing: t("সেলাই কারখানা, ২২ জন শ্রমিক", "Sewing factory, 22 workers"), shoe: t("জুতার কারখানা, ১৯ জন শ্রমিক", "Shoe factory, 19 workers") };
  return <main className="center">{top}
    <div><h1>{t("নমুনা কারখানাটি চালিয়ে দেখুন", "Try the sample factory")}</h1><p className="muted">{t("এক মাসের হাজিরা, কাজ ও মজুরি আগে থেকেই ভরা আছে। যা খুশি লিখুন বা বদলান। কোনো account লাগবে না।", "A month of attendance, work and wages is already there. Change anything you like. No account needed.")}</p></div>
    {seen.broken ? <><Note tone="bad">{t("ডেমোটি এই ব্রাউজারে খোলা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন, অথবা Chrome-এর নতুন সংস্করণে খুলুন।", "The demo could not open here. Check your internet and try again, or use a recent Chrome.")}</Note><Button wide onClick={() => location.reload()}>{t("আবার চেষ্টা করুন", "Try again")}</Button></> : <>
      {!want && <><Pick label={t("কোন কারখানা", "Which factory")} options={Object.entries(names) as [string, string][]} value={kind} onChange={setKind} /><Pick label={t("কে হিসেবে দেখবেন", "Look around as")} options={Object.keys(ROLE).map((r) => [r, word(ROLE, r)] as [string, string])} value={role} onChange={setRole} /></>}
      <Button wide busy={want} onClick={() => setWant(true)}>{t("কারখানায় ঢুকুন", "Enter the factory")}</Button>
      {!ready && <Field label={t("কারখানা নামছে, প্রথমবার প্রায় ১২ MB", "Getting the factory, about 12 MB the first time")}><progress max={1} value={seen.part} style={{ width: "100%", accentColor: "var(--accent)" }} /></Field>}
    </>}
    <p className="small muted">{t("ডেমোতে যা লেখেন তা শুধু আপনার এই ব্রাউজারে থাকে। পাতা নতুন করে খুললে আবার শুরুর অবস্থায় ফেরে।", "What you enter stays in this browser only. Reloading the page brings the sample back.")} <a href={BUY}>{t("প্যাকেজ দেখুন", "See the packages")}</a></p>
  </main>;
}
