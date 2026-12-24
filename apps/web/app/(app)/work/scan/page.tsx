"use client";
import { useEffect, useState } from "react";
import { Button, Empty, Field, Input, Loading, n, Note, NumberInput, qtyText, Select, t, Tag } from "@k/ui";
import { ApiError, call, fail, offline } from "@/lib/api";
import { todayDhaka } from "@/lib/hooks";
import { offlineData, outbox } from "@/lib/outbox";
import { Page } from "@/lib/page";
import { Scanner } from "@/lib/scan";
import { type Lists, stepsOf, useNames } from "@/lib/workform";
import { ScanLine } from "lucide-react";
/** একজন শ্রমিক ও ধাপ বেছে একটানা অনেক বান্ডিল। শ্রমিকের কার্ড স্ক্যান করলে শ্রমিক বদলায়। */
export default function Scan() {
  const [l, setL] = useState<Lists | null>(null), names = useNames(l), [worker, setWorker] = useState(""), [step, setStep] = useState(""), [reject, setReject] = useState<number | null>(null), [code, setCode] = useState(""), [log, setLog] = useState<{ code: string; text: string; tone: "done" | "bad" | "wait" }[]>([]);
  useEffect(() => { void offlineData().then(setL).catch(fail); }, []);
  if (!l) return <Loading />;
  const push = (c: string, text: string, tone: "done" | "bad" | "wait") => setLog((x) => [{ code: c, text, tone }, ...x].slice(0, 40));
  const got = async (raw: string) => {
    const c = raw.trim(); setCode("");
    if (c.startsWith("KW:") || l.workers.some((w) => w.code === c)) { const w = l.workers.find((x) => x.id === c.slice(3) || x.code === c.replace("KW:", "")); if (w) { setWorker(w.id); push(w.name, t("শ্রমিক বদলেছে", "Worker changed"), "wait"); } else push(c, t("এই কার্ড আপনার তালিকায় নেই", "This card is not on your list"), "bad"); return; }
    const b = l.bundles.find((x) => x.code === c.toUpperCase().replace(/^KB:/, "") || x.id === c.replace(/^KB:/, ""));
    if (!b) return push(c.slice(0, 24), t("এই কোডের বান্ডিল নেই", "No bundle has this code"), "bad");
    if (!worker) return push(b.code, t("আগে শ্রমিক বাছুন বা কার্ড স্ক্যান করুন", "Choose the worker or scan their card first"), "bad");
    const lot = names.lot(b.lotId), steps = stepsOf(l, lot.productId); let s = steps.find((x) => x.id === step) ?? steps.find((x) => x.id === l.last.find((y) => y.workerId === worker)?.stepId);
    if (!s && steps.length === 1) s = steps[0]; if (!s) return push(b.code, t("আগে ধাপ বাছুন", "Choose the step first"), "bad");
    const bad = Math.min(reject ?? 0, b.qtyM), d = { id: crypto.randomUUID(), date: todayDhaka(), workerId: worker, productId: lot.productId, stepId: s.id, size: b.size, lotId: b.lotId, bundleId: b.id, goodM: b.qtyM - bad, rejectM: bad, rejectReason: bad ? "worker" : null, source: "qr", deviceAt: new Date().toISOString() }, text = `${names.worker(worker)!.name}: ${s.name}, ${qtyText(d.goodM)}`;
    setReject(null);
    try { const r = await call("POST", "/api/work", { ...d, confirm: true }); push(b.code, text + (r.status === "submitted" ? t(", অনুমোদনের অপেক্ষায়", ", waiting for approval") : ""), "done"); }
    catch (e) { if (offline(e)) { await outbox.add("work", d, text); push(b.code, text + t(", ফোনে আছে", ", kept here"), "wait"); } else push(b.code, (e as ApiError).message, "bad"); }
  };
  if (!l.bundles.length) return <Page back="/work" title={t("বান্ডিল স্ক্যান", "Scan bundles")}><Empty icon={<ScanLine size={44} />} title={t("কোনো বান্ডিল নেই", "No bundles yet")}>{t("লট খুলে বান্ডিল ভাগ করলে QR লেবেল ছাপা যায়। তারপর এখানে স্ক্যান হবে।", "Split a lot into bundles and print the QR labels, then scan them here.")}</Empty></Page>;
  return <Page back="/work" title={t("বান্ডিল স্ক্যান", "Scan bundles")} help={t("শ্রমিক ও ধাপ বেছে একটার পর একটা বান্ডিল ধরুন। শ্রমিকের কার্ড ধরলে শ্রমিক বদলে যায়।", "Choose the worker and step, then scan bundle after bundle. Scanning a worker's card switches the worker.")}><div className="two"><div className="stack"><div className="cols"><Field label={t("শ্রমিক", "Worker")}><Select value={worker} onChange={(e) => setWorker(e.target.value)}><option value="">{t("বাছুন", "Choose")}</option>{l.workers.map((w) => <option key={w.id} value={w.id}>{w.name} ({n(w.code)})</option>)}</Select></Field><Field label={t("ধাপ", "Step")}><Select value={step} onChange={(e) => setStep(e.target.value)}><option value="">{t("শ্রমিকের শেষ ধাপ", "Their last step")}</option>{l.steps.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field><Field label={t("পরের বান্ডিলে বাতিল", "Rejected in the next one")}><NumberInput scale={3} value={reject} onChange={setReject} /></Field></div><Scanner reason={t("বান্ডিলের QR পড়তে ক্যামেরা লাগে।", "The camera is used to read bundle codes.")} onCode={got} /><div className="row"><div className="grow"><Input value={code} placeholder={t("বান্ডিলের কোড", "Bundle code")} aria-label={t("বান্ডিলের কোড", "Bundle code")} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && code) void got(code); }} /></div><Button kind="line" disabled={!code} onClick={() => got(code)}>{t("লিখুন", "Enter")}</Button></div></div>
    <section className="sheet pad0"><h2>{t("এইমাত্র", "Just now")}: {n(log.filter((x) => x.tone === "done").length)}</h2>{log.length ? <ul className="list" aria-live="polite">{log.map((x, i) => <li key={log.length - i}><div className="item"><span className="grow"><b>{x.code}</b>{x.text}</span><Tag tone={x.tone}>{x.tone === "done" ? t("জমা", "Saved") : x.tone === "wait" ? t("দেখুন", "Note") : t("হয়নি", "Failed")}</Tag></div></li>)}</ul> : <Note>{t("বান্ডিলের লেবেল ক্যামেরার সামনে ধরুন।", "Hold a label in front of the camera.")}</Note>}</section></div></Page>;
}
