"use client";
import { useEffect, useRef, useState } from "react";
import { Flashlight, FlashlightOff } from "lucide-react";
import { Button, Note, t } from "@k/ui";
/** QR ক্যামেরা, টর্চসহ, একটানা। একই কোড ৩ সেকেন্ডের মধ্যে আবার ধরে না। */
export function Scanner({ onCode, reason }: { onCode: (code: string) => void; reason: string }) {
  const v = useRef<HTMLVideoElement>(null), track = useRef<MediaStreamTrack | null>(null), cb = useRef(onCode); cb.current = onCode;
  const [ask, setAsk] = useState(true), [err, setErr] = useState<string | null>(null), [torch, setTorch] = useState<boolean | null>(null);
  useEffect(() => { if (localStorage.getItem("cam") === "ok") setAsk(false); }, []);
  useEffect(() => {
    if (ask) return;
    let stop = false, stream: MediaStream | null = null, timer: ReturnType<typeof setTimeout>; const last = { code: "", at: 0 };
    void (async () => {
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 960 } }, audio: false }); } catch { setErr(t("ক্যামেরা চালু করা যায়নি। ফোনের সেটিংস থেকে ক্যামেরার অনুমতি দিন, অথবা কোডটি হাতে লিখুন।", "The camera could not start. Allow it in the phone settings, or type the code.")); return; }
      if (stop) { stream.getTracks().forEach((x) => x.stop()); return; }
      localStorage.setItem("cam", "ok"); const el = v.current!; el.srcObject = stream; await el.play().catch(() => undefined);
      track.current = stream.getVideoTracks()[0]!; if ((track.current.getCapabilities?.() as any)?.torch) setTorch(false);
      const { default: jsQR } = await import("jsqr"), c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true })!;
      const look = () => {
        if (stop) return;
        if (el.videoWidth) { const k = Math.min(1, 480 / el.videoWidth); c.width = el.videoWidth * k; c.height = el.videoHeight * k; g.drawImage(el, 0, 0, c.width, c.height); const r = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "dontInvert" }); if (r?.data && !(r.data === last.code && Date.now() - last.at < 3000)) { last.code = r.data; last.at = Date.now(); navigator.vibrate?.(80); cb.current(r.data); } }
        timer = setTimeout(look, 140);
      };
      look();
    })();
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((x) => x.stop()); };
  }, [ask]);
  const flip = async () => { const on = !torch; await track.current?.applyConstraints({ advanced: [{ torch: on } as any] }).catch(() => undefined); setTorch(on); };
  if (err) return <Note tone="bad">{err}</Note>;
  if (ask) return <div className="sheet stack"><p>{reason}</p><Button onClick={() => setAsk(false)}>{t("ক্যামেরা চালু করুন", "Start the camera")}</Button></div>;
  return <div className="cam"><video ref={v} playsInline muted /><div className="aim" />{torch !== null && <Button kind="line" style={{ position: "absolute", bottom: 10, right: 10 }} icon={torch ? <FlashlightOff size={20} /> : <Flashlight size={20} />} onClick={flip}>{torch ? t("টর্চ বন্ধ", "Torch off") : t("টর্চ", "Torch")}</Button>}</div>;
}
