"use client";
import { useEffect, useRef, useState } from "react";
import { parseDecimal } from "@k/core";
import { Button, Failed, Field, Input, Loading, n, Note, Qty, Select, t, toast } from "@k/ui";
import { ApiError, call, fail, offline } from "@/lib/api";
import { todayDhaka } from "@/lib/hooks";
import { offlineData } from "@/lib/outbox";
import { Page } from "@/lib/page";
import { cellHint, type Lists, stepsOf } from "@/lib/workform";
interface Cell { text: string; id: string; state?: "ok" | "err" | "ask"; why?: string }
const read = (s: string) => { const p = s.split("/").map((x) => parseDecimal(x.trim() || "0", 3)); return p.length > 3 || p.some((v) => v === null || v < 0) || !p.some((v) => v) ? null : { goodM: p[0]!, rejectM: p[1] ?? 0, repairM: p[2] ?? 0 }; };
/** খাতা দেখে তোলার ছক: সারিতে শ্রমিক, কলামে ধাপ। পুরোটাই কীবোর্ডে; Excel থেকে paste চলে। */
export default function Grid() {
  const [l, setL] = useState<Lists | null>(null), [err, setErr] = useState<ApiError | null>(null), [productId, setP] = useState(""), [size, setSize] = useState(""), [team, setTeam] = useState(""), [date, setDate] = useState(todayDhaka()), [cells, setCells] = useState<Record<string, Cell>>({}), [busy, setBusy] = useState(false), box = useRef<HTMLTableSectionElement>(null);
  const load = () => offlineData().then((d: Lists) => { setL(d); setErr(null); setP((p) => p || d.products[0]?.id || ""); }).catch(setErr);
  useEffect(() => { void load(); }, []);
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (Object.values(cells).some((c) => c.text && c.state !== "ok")) e.preventDefault(); }; window.addEventListener("beforeunload", f); return () => window.removeEventListener("beforeunload", f); }, [cells]);
  if (err) return <Failed offline={offline(err)} message={err.message} retry={load} />; if (!l) return <Loading />;
  const steps = productId ? stepsOf(l, productId) : [], rows = l.workers.filter((w) => !team || w.teamId === team), key = (r: number, c: number) => `${rows[r]!.id}|${steps[c]!.id}`;
  const put = (k: string, text: string) => setCells((x) => ({ ...x, [k]: { text, id: x[k] && x[k]!.state !== "ok" ? x[k]!.id : crypto.randomUUID() } }));
  const focus = (r: number, c: number) => { const el = box.current?.querySelector<HTMLInputElement>(`[data-at="${r}:${c}"]`); el?.focus(); el?.select(); };
  const keyDown = (e: React.KeyboardEvent, r: number, c: number) => {
    const go = (a: number, b: number) => { e.preventDefault(); focus(a, b); };
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void save(); }
    else if (e.key === "Enter" || e.key === "ArrowDown") r + 1 < rows.length ? go(r + 1, c) : c + 1 < steps.length ? go(0, c + 1) : e.preventDefault();
    else if (e.key === "ArrowUp" && r > 0) go(r - 1, c);
    else if (e.key === "ArrowRight" && (e.target as HTMLInputElement).selectionStart === (e.target as HTMLInputElement).value.length && c + 1 < steps.length) go(r, c + 1);
    else if (e.key === "ArrowLeft" && (e.target as HTMLInputElement).selectionStart === 0 && c > 0) go(r, c - 1);
  };
  const paste = (e: React.ClipboardEvent, r: number, c: number) => { const text = e.clipboardData.getData("text"); if (!/[\t\n]/.test(text.trim())) return; e.preventDefault(); text.replace(/\r/g, "").replace(/\n$/, "").split("\n").forEach((line, i) => line.split("\t").forEach((v, j) => { if (r + i < rows.length && c + j < steps.length && v.trim()) put(key(r + i, c + j), v.trim()); })); };
  const todo = Object.entries(cells).filter(([k, c]) => c.text.trim() && c.state !== "ok" && rows.some((w) => k.startsWith(w.id)) && steps.some((s) => k.endsWith(s.id))), wrong = todo.filter(([, c]) => !read(c.text));
  const save = async (confirm = false) => {
    if (busy) return; if (wrong.length) { toast(t("লাল ঘরগুলোর সংখ্যা ঠিক করুন।", "Fix the marked cells first."), true); return; } if (!todo.length) return;
    setBusy(true);
    try {
      const r = await call("POST", "/api/work/grid", { rows: todo.map(([k, c]) => { const [workerId, stepId] = k.split("|"); return { id: c.id, date, workerId, stepId, productId, size: size || null, ...read(c.text)!, source: "grid", confirm: confirm || c.state === "ask" }; }) });
      setCells((x) => { const y = { ...x }; for (const o of r.rows) { const k = todo[o.i]![0]; y[k] = { ...y[k]!, state: o.error ? (o.error.code === "CONFIRM" ? "ask" : "err") : "ok", why: o.error?.message }; } return y; });
      const ok = r.rows.filter((o: any) => !o.error).length, bad = r.rows.length - ok; toast(bad ? t(`${n(ok)}টি সেভ, ${n(bad)}টি দেখুন`, `${ok} saved, ${bad} to check`) : t(`${n(ok)}টি কাজ সেভ হয়েছে`, `${ok} entries saved`), bad > 0);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const sum = (c: number) => rows.reduce((s, _w, r) => s + (read(cells[key(r, c)]?.text ?? "")?.goodM ?? 0), 0), issues = todo.filter(([, c]) => c.why), nameOf = (k: string) => `${l.workers.find((w) => k.startsWith(w.id))?.name}, ${l.steps.find((s) => k.endsWith(s.id))?.name}`;
  return <Page back="/work" title={t("খাতা থেকে তুলুন", "Copy from the book")} help={<>{t("Enter বা নিচের তীর: পরের শ্রমিক। Tab: পরের ধাপ। Ctrl+Enter: সেভ। Excel থেকে কপি করে যেকোনো ঘরে paste করা যায়।", "Enter or down: next worker. Tab: next step. Ctrl+Enter: save. You can paste a block from Excel.")} {t("ঘরে লিখুন", "In a cell type")} {cellHint()}</>} actions={<Button busy={busy} disabled={!todo.length} onClick={() => save()}>{todo.length ? t(`${n(todo.length)}টি সেভ করুন`, `Save ${todo.length}`) : t("সেভ করুন", "Save")}</Button>}>
    <section className="sheet flat cols"><Field label={t("তারিখ", "Date")}><Input type="date" value={date} max={todayDhaka()} onChange={(e) => e.target.value && setDate(e.target.value)} /></Field><Field label={t("পণ্য", "Product")}><Select value={productId} onChange={(e) => { setP(e.target.value); setSize(""); }}>{l.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>{(l.products.find((p) => p.id === productId)?.sizes.length ?? 0) > 0 && <Field label={t("সাইজ", "Size")}><Select value={size} onChange={(e) => setSize(e.target.value)}><option value="">{t("সব", "Any")}</option>{l.products.find((p) => p.id === productId).sizes.map((s: string) => <option key={s} value={s}>{n(s)}</option>)}</Select></Field>}<Field label={t("দল", "Team")}><Select value={team} onChange={(e) => setTeam(e.target.value)}><option value="">{t("সবাই", "Everyone")}</option>{l.teams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field></section>
    <p className="muted small">{cellHint()}</p>{issues.map(([k, c]) => <Note key={k} tone={c.state === "ask" ? "wait" : "bad"}>{nameOf(k)}: {c.why}{c.state === "ask" && ` ${t("ঠিক থাকলে আবার সেভ চাপুন।", "If it is right, press save again.")}`}</Note>)}
    <div className="tw" style={{ maxHeight: "68dvh", overflow: "auto" }}><table className="t grid-in"><thead><tr><th style={{ position: "sticky", top: 0, zIndex: 2 }}>{t("শ্রমিক", "Worker")}</th>{steps.map((s) => <th key={s.id} className="n" style={{ position: "sticky", top: 0, zIndex: 1 }}>{s.name}</th>)}</tr></thead><tbody ref={box}>{rows.map((w, r) => <tr key={w.id}><td className="nm2">{w.name} <span className="muted small">{n(w.code)}</span></td>{steps.map((s, c) => { const v = cells[key(r, c)]; return <td key={s.id} className={v?.state === "ok" ? "ok" : v?.text && (v.state || !read(v.text)) ? "err" : ""}><input inputMode="decimal" data-at={`${r}:${c}`} aria-label={`${w.name}, ${s.name}`} value={v?.text ?? ""} onChange={(e) => put(key(r, c), e.target.value)} onKeyDown={(e) => keyDown(e, r, c)} onPaste={(e) => paste(e, r, c)} /></td>; })}</tr>)}</tbody><tfoot><tr><td>{t("মোট", "Total")}</td>{steps.map((s, c) => <td key={s.id} className="n" style={{ padding: "10px" }}><Qty v={sum(c)} /></td>)}</tr></tfoot></table></div></Page>;
}
