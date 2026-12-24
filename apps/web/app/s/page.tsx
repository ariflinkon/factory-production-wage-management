"use client";
import { useEffect, useState } from "react";
import { Button, day, Failed, Loading, n, t } from "@k/ui";
import { ApiError, call, fail, offline, openFile } from "@/lib/api";
import { SlipLines } from "@/lib/slip";
/** শেয়ার করা স্লিপ, চালান বা বিল */
export default function Shared() {
  const [d, set] = useState<any>(null), [err, setErr] = useState<ApiError | null>(null), [token, setToken] = useState("");
  const load = async (k: string) => { try { set(await call("POST", "/api/public/slip", { token: k })); setErr(null); } catch (e) { setErr(e as ApiError); } };
  useEffect(() => { const k = location.hash.slice(1); setToken(k); void load(k); }, []);
  if (err) return <main className="center"><Failed offline={offline(err)} message={err.message} retry={offline(err) ? () => load(token) : undefined} /></main>;
  if (!d) return <main className="center"><Loading /></main>;
  const s = d.slip;
  return <main className="center"><div className="row">{d.factory.logo && <img src={d.factory.logo} alt="" height={44} />}<b>{d.factory.name}</b></div><div><h1>{t("মজুরি স্লিপ", "Wage slip")}</h1><p>{s.worker.name} ({n(s.worker.code)}), {day(s.from)} – {day(s.to)}</p></div><section className="sheet pad0"><SlipLines s={s} /></section><Button kind="line" onClick={() => openFile("/api/public/slip", "slip.pdf", { token, file: true }).catch(fail)}>{t("PDF নামান", "Download PDF")}</Button></main>;
}
