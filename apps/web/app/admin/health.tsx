"use client";
import { n, Note, t, Tag } from "@k/ui";
import { Show, useGet } from "@/lib/hooks";
interface H { backup: { hours: number | null; size: number | null; remote: boolean; late: boolean }; restore: { days: number | null; ok: boolean | null; late: boolean }; stuckPhones: number; errors: boolean }
/** Backup, ফেরানোর পরীক্ষা, sync ও ভুলের রিপোর্ট এক নজরে */
export function Health() {
  const q = useGet<H>("/api/admin/health");
  return <Show q={q}>{(h) => <><section className="sheet pad0"><ul className="list">
    <Row bad={h.backup.late} title={t("Backup", "Backup")}>{h.backup.hours === null ? t("এখনো একবারও হয়নি। সার্ভারে প্রতিদিনের কাজটি বসান।", "Never run. Set up the daily job on the server.") : t(`${n(h.backup.hours)} ঘণ্টা আগে, ${n(((h.backup.size ?? 0) / 1_048_576).toFixed(1))} MB`, `${h.backup.hours} hours ago, ${((h.backup.size ?? 0) / 1_048_576).toFixed(1)} MB`)}</Row>
    <Row bad={!h.backup.remote} title={t("আলাদা জায়গায় কপি", "Offsite copy")}>{h.backup.remote ? t("যাচ্ছে", "Working") : t("সেট করা হয়নি। সার্ভার নষ্ট হলে backup-ও যাবে।", "Not set. If the server is lost, so is the backup.")}</Row>
    <Row bad={h.restore.late} title={t("ফেরানোর পরীক্ষা", "Restore test")}>{h.restore.days === null ? t("এখনো হয়নি। মাসে একবার চালান।", "Never run. Run it monthly.") : h.restore.ok ? t(`${n(h.restore.days)} দিন আগে, সব হিসাব মিলেছে`, `${h.restore.days} days ago, all ledgers matched`) : t("শেষ পরীক্ষায় মেলেনি। এখনই সার্ভারের log দেখুন।", "The last test failed. Check the server log now.")}</Row>
    <Row bad={h.stuckPhones > 0} title={t("আটকে থাকা ফোন", "Phones not syncing")}>{h.stuckPhones ? t(`${n(h.stuckPhones)}টি ফোনে ২ দিনের বেশি এন্ট্রি জমে আছে`, `${h.stuckPhones} phones have held entries for over 2 days`) : t("কোনোটি নেই", "None")}</Row>
    <Row bad={!h.errors} title={t("ভুলের রিপোর্ট", "Error reports")}>{h.errors ? t("চালু", "On") : t("সেট করা হয়নি", "Not set")}</Row>
  </ul></section><Note>{t("Backup ও ফেরানোর ধাপ docs/BACKUP.md-এ।", "Steps are in docs/BACKUP.md.")}</Note></>}</Show>;
}
const Row = ({ bad, title, children }: { bad: boolean; title: string; children: React.ReactNode }) => <li><div className="item"><span className="grow"><b>{title}</b><br /><span className="muted">{children}</span></span><Tag tone={bad ? "bad" : "done"}>{bad ? t("দেখুন", "Check") : t("ঠিক আছে", "OK")}</Tag></div></li>;
