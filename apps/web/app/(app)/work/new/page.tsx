"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { parseDecimal } from "@k/core";
import { ChevronRight, ScanLine, Users } from "lucide-react";
import { Button, Checkbox, Dialog, Empty, Failed, Field, Input, Keypad, Loading, n, Note, NumberInput, Pick, qtyText, t, typeKey } from "@k/ui";
import { ApiError, fail, offline, send } from "@/lib/api";
import { todayDhaka, useCan } from "@/lib/hooks";
import { offlineData, outbox } from "@/lib/outbox";
import { Chooser, Page } from "@/lib/page";
import { type Lists, stepsOf, useNames } from "@/lib/workform";
import { FAULT, word } from "@/lib/words";
type Box = "good" | "reject" | "repair";
/** চার চাপ: শ্রমিক → সংখ্যা → জমা। শেষ কাজটি আগে থেকে বসানো থাকে। */
export default function NewWork() {
  const can = useCan(), [l, setL] = useState<Lists | null>(null), [err, setErr] = useState<ApiError | null>(null), names = useNames(l);
  const [who, setWho] = useState<{ workerId?: string; teamId?: string } | null>(null), [job, setJob] = useState<{ productId: string; stepId: string; size: string | null; lotId: string | null } | null>(null), [num, setNum] = useState<Record<Box, string>>({ good: "", reject: "", repair: "" }), [box, setBox] = useState<Box>("good"), [minutes, setMinutes] = useState<number | null>(null), [fault, setFault] = useState("worker"), [repair, setRepair] = useState(false), [date, setDate] = useState(todayDhaka()), [pick, setPick] = useState<"who" | "product" | "step" | "size" | "lot" | null>(null), [busy, setBusy] = useState(false), [last, setLast] = useState<string | null>(null), saving = useRef(false);
  const load = () => offlineData().then((d) => { setL(d); setErr(null); }).catch(setErr);
  useEffect(() => { void load(); }, []);
  // লটের পাতা থেকে এলে পণ্য ও লট আগে থেকে বসানো থাকে
  const pinned = useRef<string | null>(null); useEffect(() => { pinned.current = new URLSearchParams(location.search).get("lot"); }, []);
  if (err) return <Failed offline={offline(err)} message={offline(err) ? t("প্রথমবার নেট লাগবে, যাতে শ্রমিক ও কাজের তালিকা ফোনে আসে।", "Connect once so the lists are saved on this device.") : err.message} retry={load} />;
  if (!l) return <Loading />;
  if (!l.workers.length) return <Empty icon={<Users size={44} />} title={t("কোনো শ্রমিক নেই", "No workers yet")} action={can("worker.write") && <Link className="btn" href="/workers/edit">{t("শ্রমিক যোগ করুন", "Add a worker")}</Link>}>{t("আগে শ্রমিক যোগ করুন, তারপর কাজ জমা দিন।", "Add a worker first.")}</Empty>;
  const choose = (w: { workerId?: string; teamId?: string }) => {
    setWho(w); setPick(null); const p = w.workerId ? l.last.find((x) => x.workerId === w.workerId) : null, pin = names.lot(pinned.current);
    if (pin) { const all = stepsOf(l, pin.productId), s = all.find((x) => x.id === p?.stepId) ?? all[0]; if (s) return setJob({ productId: pin.productId, stepId: s.id, size: pin.size, lotId: pin.id }); }
    if (p && names.product(p.productId) && names.step(p.stepId)) setJob({ productId: p.productId, stepId: p.stepId, size: p.size, lotId: names.lot(p.lotId) ? p.lotId : null });
    else if (!job && l.products.length === 1) { const s = stepsOf(l, l.products[0].id); if (s.length === 1) setJob({ productId: l.products[0].id, stepId: s[0].id, size: null, lotId: null }); }
  };
  const product = names.product(job?.productId), step = names.step(job?.stepId), lot = names.lot(job?.lotId), m = (b: Box) => (num[b] ? (parseDecimal(num[b], 3) ?? 0) : 0), label = who?.workerId ? names.worker(who.workerId)?.name : names.team(who?.teamId)?.name;
  const whole = /পিস|জোড়া|ব্যাগ|সেট|প্যাকেট|pc|pair/i.test(product?.unit ?? "পিস");
  const save = async () => {
    if (saving.current) return; saving.current = true; setBusy(true);
    const id = crypto.randomUUID(), d = { id, date, ...who, ...job!, goodM: m("good"), rejectM: m("reject"), repairM: repair ? 0 : m("repair"), rejectReason: m("reject") ? fault : null, kind: repair ? "repair" : "work", minutes, source: "app", deviceAt: new Date().toISOString() }, text = `${label}: ${step.name}, ${qtyText(d.goodM)} ${product.unit}`;
    const done = (s: string) => { setLast(s); setNum({ good: "", reject: "", repair: "" }); setBox("good"); setRepair(false); setMinutes(null); setL({ ...l, last: who!.workerId ? [{ workerId: who!.workerId, ...job }, ...l.last.filter((x) => x.workerId !== who!.workerId)] : l.last }); setWho(null); navigator.vibrate?.(60); };
    try {
      // নেট থাকলে সরাসরি, যাতে ভুল হলে এখনই জানা যায়; না থাকলে ফোনে জমা
      const r = await send("POST", "/api/work", d);
      done(text + (r.status === "submitted" ? t(" (অনুমোদনের অপেক্ষায়)", " (waiting for approval)") : r.rateMissing && can("rate.read") ? t(" (রেট বসেনি)", " (no rate yet)") : ""));
    } catch (e) {
      if (offline(e)) { try { await outbox.add("work", d, text); done(text + t(" (ফোনে আছে)", " (kept on this device)")); } catch (x) { fail(x); } } else fail(e);
    } finally { saving.current = false; setBusy(false); }
  };
  const people = [...l.workers.map((w) => ({ ...w, k: "w" })), ...l.teams.filter((x) => l.workers.some((w) => w.teamId === x.id)).map((x) => ({ ...x, k: "t", code: "" }))];
  const absent = who?.workerId && date === l.date && ["absent", "leave"].includes(l.today.find((a) => a.workerId === who.workerId)?.status);
  return <Page back="/work" title={t("কাজ জমা", "Enter work")} help={t("শ্রমিক বাছুন, আগের কাজটি নিজে বসবে। সংখ্যা চেপে 'জমা দিন'। বাতিল বা মেরামতের পিস আলাদা ঘরে লিখুন।", "Pick the worker; their last job is filled in. Type the count and submit. Put rejected and repair pieces in their own boxes.")} actions={<Link className="btn line" href="/work/scan"><ScanLine size={20} />{t("QR স্ক্যান", "Scan QR")}</Link>}>
    {last && !who && <Note tone="done"><span role="status">{last}</span></Note>}
    <div className="entry"><div className="stack" style={{ gap: 8 }}>
      <button type="button" className="choice" onClick={() => setPick("who")}><span className="grow"><small>{t("কে করেছে", "Who")}</small><b>{label ?? t("শ্রমিক বা দল বাছুন", "Choose a worker or team")}</b></span><ChevronRight /></button>
      {who && <><button type="button" className="choice" onClick={() => setPick("product")}><span className="grow"><small>{t("কাজ", "Job")}</small><b>{product && step ? `${product.name}: ${step.name}` : t("পণ্য ও ধাপ বাছুন", "Choose product and step")}</b></span><ChevronRight /></button>
        {product && step && (product.sizes.length > 0 || l.lots.some((x) => x.productId === product.id)) && <div className="row">{product.sizes.length > 0 && <Button kind="line" onClick={() => setPick("size")}>{t("সাইজ", "Size")}: {job!.size ? n(job!.size) : t("সব", "Any")}</Button>}{l.lots.some((x) => x.productId === product.id) && <Button kind="line" onClick={() => setPick("lot")}>{t("লট", "Lot")}: {lot?.code ?? t("নেই", "None")}</Button>}</div>}
        {absent && <Note tone="wait">{t("আজ এই শ্রমিক অনুপস্থিত লেখা আছে।", "This worker is marked absent today.")}</Note>}
        <div className="row"><Input type="date" style={{ width: 170 }} aria-label={t("কাজের তারিখ", "Work date")} value={date} max={todayDhaka()} onChange={(e) => e.target.value && setDate(e.target.value)} />{date !== todayDhaka() && <span className="neg">{t("আজকের তারিখ নয়", "Not today")}</span>}<Checkbox label={t("মেরামতের কাজ", "Repair work")} checked={repair} onChange={setRepair} /></div></>}</div>
      {who && product && step && <div className="stack" style={{ gap: 8 }}><div className="counter">{([["good", repair ? t("মেরামত হয়েছে", "Repaired") : t("ভালো", "Good")], ["reject", t("বাতিল", "Rejected")], ...(repair ? [] : [["repair", t("মেরামত লাগবে", "To repair")]])] as [Box, string][]).map(([k, x]) => <button key={k} type="button" aria-pressed={box === k} onClick={() => setBox(k)}><small>{x}</small><b>{num[k] ? n(num[k]) : k === "good" ? "–" : n(0)}</b></button>)}</div>
        {m("reject") > 0 && <Pick label={t("বাতিলের কারণ", "Why rejected")} options={Object.keys(FAULT).map((k) => [k, word(FAULT, k)] as const)} value={fault} onChange={setFault} />}
        {who.workerId && names.worker(who.workerId)?.timed && <Field label={t("এই কাজে কত মিনিট (ঐচ্ছিক)", "Minutes on this job (optional)")} hint={t("লিখলে এই সময়ের মজুরি বা মেশিনের খরচ ঠিক লটে যায়", "It puts the cost of this time on the right lot")}><NumberInput scale={0} value={minutes} onChange={setMinutes} /></Field>}
        <Keypad dot={!whole} onKey={(k) => setNum({ ...num, [box]: typeKey(num[box], k) })} />
        <Button wide busy={busy} disabled={!(m("good") + m("reject") + m("repair"))} onClick={save}>{t("জমা দিন", "Submit")}</Button></div>}</div>
    {pick === "who" && <Chooser title={t("কে করেছে?", "Who did it?")} list={people} label={(w) => w.name} sub={(w) => (w.k === "t" ? t("পুরো দল, ভাগ হবে", "Whole team, shared") : [n(w.code), names.step(l.last.find((x) => x.workerId === w.id)?.stepId)?.name].filter(Boolean).join(" · "))} find={(w) => `${w.name} ${w.code}`} onPick={(w) => choose(w.k === "t" ? { teamId: w.id } : { workerId: w.id })} onClose={() => setPick(null)} />}
    {pick === "product" && <Chooser title={t("কোন পণ্য?", "Which product?")} list={l.products} label={(p) => p.name} find={(p) => p.name} onPick={(p) => { const s = stepsOf(l, p.id); setJob({ productId: p.id, stepId: s.length === 1 ? s[0].id : "", size: null, lotId: null }); setPick(s.length === 1 ? null : "step"); }} onClose={() => setPick(null)} />}
    {pick === "step" && product && <Chooser title={t(`${product.name}: কোন ধাপ?`, `${product.name}: which step?`)} list={stepsOf(l, product.id)} label={(s) => s.name} find={(s) => s.name} onPick={(s) => { setJob({ ...job!, stepId: s.id }); setPick(null); }} onClose={() => setPick(null)} />}
    {pick === "size" && product && <Dialog title={t("সাইজ", "Size")} onClose={() => setPick(null)}><Pick options={[["", t("সব", "Any")], ...product.sizes.map((s: string) => [s, n(s)])] as any} value={job!.size ?? ""} onChange={(v: string) => { setJob({ ...job!, size: v || null }); setPick(null); }} /></Dialog>}
    {pick === "lot" && product && <Chooser title={t("কোন লট?", "Which lot?")} list={[{ id: "", code: t("লট ছাড়া", "No lot") }, ...l.lots.filter((x) => x.productId === product.id)] as any[]} label={(x) => x.code} sub={(x) => (x.qtyM ? `${qtyText(x.qtyM)} ${product.unit}` : null)} find={(x) => x.code} onPick={(x) => { setJob({ ...job!, lotId: x.id || null, size: x.size ?? job!.size }); setPick(null); }} onClose={() => setPick(null)} />}
  </Page>;
}
