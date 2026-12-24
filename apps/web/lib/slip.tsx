"use client";
import { useState } from "react";
import { MessageCircle, Printer } from "lucide-react";
import { Button, day, Dialog, n, Note, Pick, Qty, Rate, t, Taka, toast } from "@k/ui";
import { fail, openFile, raw, shareLink } from "./api";
import { isApp, Native, platform } from "./native";
const CUTS = ["absence", "fine", "damage", "other_cut", "pf"];
/** স্লিপের হিসাব: প্রতি লাইনে চাপলে "কীভাবে এলো" */
export function SlipLines({ s }: { s: any }) {
  const [open, set] = useState<number | null>(null), adds = s.lines.filter((l: any) => !CUTS.includes(l.kind)), cuts = s.lines.filter((l: any) => CUTS.includes(l.kind));
  const Line = ({ l, i, neg }: { l: any; i: number; neg?: boolean }) => <tr><td>{l.how ? <button type="button" className="how" aria-expanded={open === i} onClick={() => set(open === i ? null : i)}>{l.label}</button> : l.label}{l.qtyM !== undefined && l.rateE4 ? <><br /><span className="small muted"><Qty v={l.qtyM} /> × <Rate v={l.rateE4} /></span></> : null}{open === i && <p className="small" style={{ background: "var(--run-soft)", padding: "6px 10px", marginTop: 4 }}>{n(l.how)}</p>}</td><td className="n"><Taka v={neg ? -l.amount : l.amount} /></td></tr>;
  return <table className="t"><tbody>{adds.map((l: any, i: number) => <Line key={i} l={l} i={i} />)}<tr><td><b>{t("মোট আয়", "Total earned")}</b></td><td className="n"><b><Taka v={s.gross} /></b></td></tr>{Number(s.prior) !== 0 && <tr><td>{s.prior > 0 ? t("আগের পাওনা", "Owed from before") : t("আগের বিয়োগ", "Carried from before")}</td><td className="n"><Taka v={s.prior} /></td></tr>}{cuts.map((l: any, i: number) => <Line key={"c" + i} l={l} i={1000 + i} neg />)}{s.loanCut > 0 && <tr><td>{t("অগ্রিমের কিস্তি", "Advance instalment")}{s.loans?.map((l: any) => <span key={l.id} className="small muted" style={{ display: "block" }}>{t("এরপর বাকি", "Left after this")} <Taka v={l.balanceAfter} /></span>)}</td><td className="n"><Taka v={-s.loanCut} /></td></tr>}</tbody><tfoot><tr><td>{t("হাতে পাবে", "To receive")}</td><td className="n big"><Taka v={s.net} /></td></tr>{Number(s.carry) < 0 && <tr><td>{t("পরের মেয়াদে যাবে", "Goes to the next period")}</td><td className="n"><Taka v={s.carry} /></td></tr>}</tfoot></table>;
}
/** প্রিন্ট ও শেয়ার। ফোনে Bluetooth প্রিন্টার, ওয়েবে PDF। */
export function PrintSlips({ path, one, onClose }: { path: string; one?: { id: string; name: string; from: string; to: string }; onClose: () => void }) {
  const [size, set] = useState<"a4" | "a5" | "80" | "58">(one ? "a5" : "a4"), [busy, setBusy] = useState(false), roll = size === "58" || size === "80", bt = isApp() && platform() === "android" && roll;
  const url = (as: string) => `${path}${path.includes("?") ? "&" : "?"}size=${size}&as=${as}`;
  const go = async () => {
    setBusy(true);
    try {
      if (!bt) await openFile(url("pdf"), "slip.pdf");
      else { const { devices } = await Native.printer.list!(); if (!devices.length) throw new Error("none"); const b = new Uint8Array(await (await raw("GET", url("escpos"))).arrayBuffer()); let s = ""; for (const x of b) s += String.fromCharCode(x); await Native.printer.print!({ address: localStorage.getItem("printer") ?? devices[0].address, data: btoa(s) }); toast(t("প্রিন্টারে পাঠানো হয়েছে", "Sent to the printer")); }
    } catch (e) { if ((e as Error).message === "none") toast(t("ফোনের Bluetooth সেটিংসে আগে প্রিন্টার জোড়া দিন।", "Pair the printer in the phone's Bluetooth settings first."), true); else fail(e); } finally { setBusy(false); }
  };
  return <Dialog title={one ? one.name : t("স্লিপ প্রিন্ট", "Print slips")} onClose={onClose}><Pick label={t("কাগজ", "Paper")} options={[["a4", t("A4, এক পাতায় কয়েকটি", "A4, several per page")], ["a5", "A5"], ["80", t("৮০mm রোল", "80mm roll")], ["58", t("৫৮mm রোল", "58mm roll")]]} value={size} onChange={set} />{roll && !bt && <Note>{t("প্রিন্টের জানালায় কাগজের মাপ রোলের সঙ্গে মিলিয়ে নিন।", "Match the paper size to the roll in the print window.")}</Note>}<footer>{one && <Button kind="line" icon={<MessageCircle size={20} />} onClick={() => shareLink("slip", one.id, t(`${one.name}, ${day(one.from)} থেকে ${day(one.to)} মজুরির স্লিপ:`, `${one.name}, wage slip ${day(one.from)} to ${day(one.to)}:`)).catch(fail)}>{t("WhatsApp-এ লিংক", "Link on WhatsApp")}</Button>}<Button busy={busy} icon={<Printer size={20} />} onClick={go}>{bt ? t("প্রিন্ট করুন", "Print") : t("PDF খুলুন", "Open PDF")}</Button></footer></Dialog>;
}
