"use client";
import Link from "next/link";
import { t } from "@k/ui";
import { Wordmark } from "@/lib/boot";
export default function Privacy() {
  const rows: [string, string][] = [
    [t("নাম, কোড, পদ, যোগদানের তারিখ", "Name, code, designation, joining date"), t("হাজিরা, কাজ ও মজুরি ঠিক শ্রমিকের নামে লিখতে", "To record attendance, work and wages for the right person")],
    [t("NID, জন্মতারিখ, ছবি", "NID, date of birth, photo"), t("পরিচয় ও বয়স নিশ্চিত করতে। NID ও ছবি ঐচ্ছিক।", "To confirm identity and age. NID and photo are optional.")],
    [t("মোবাইল, বিকাশ/নগদ বা ব্যাংক নম্বর", "Mobile, bKash/Nagad or bank number"), t("মজুরি পাঠাতে ও হিসাবের লিংক দিতে", "To send wages and the record link")],
    [t("হাজিরা, কাজ, মজুরি, অগ্রিম, ছুটি", "Attendance, work, wages, advances, leave"), t("মজুরি হিসাব ও আইনের রেজিস্টার রাখতে", "To work out wages and keep the legal registers")],
  ];
  return <main className="center" style={{ maxWidth: 760 }}><Link href="/"><Wordmark /></Link><h1>{t("গোপনীয়তা: কোন তথ্য কেন রাখি", "Privacy: what we keep and why")}</h1><p>{t("কারখানার মালিক তথ্যের দায়িত্বে থাকেন। এই সফটওয়্যার তাঁর হয়ে তথ্য রাখে, অন্য কাজে ব্যবহার করে না, বিক্রিও করে না।", "The factory owner is responsible for the data. We keep it on their behalf, never use it for anything else and never sell it.")}</p>
    <section className="sheet pad0"><table className="t"><thead><tr><th>{t("তথ্য", "Data")}</th><th>{t("কেন", "Why")}</th></tr></thead><tbody>{rows.map(([a, b]) => <tr key={a}><td>{a}</td><td>{b}</td></tr>)}</tbody></table></section>
    <h2>{t("কীভাবে নিরাপদ রাখি", "How it is protected")}</h2><ul style={{ paddingLeft: 20 }}><li>{t("NID, ছবি, মোবাইল ও টাকা পাঠানোর নম্বর encrypted থাকে। কে কখন দেখল তা লেখা থাকে।", "NID, photo, mobile and payment numbers are encrypted, and every view is logged.")}</li><li>{t("এক কারখানার তথ্য অন্য কারখানা দেখতে পারে না।", "One factory can never see another's data.")}</li><li>{t("আঙুলের ছাপ বা মুখের তথ্য কখনো রাখা হয় না।", "Fingerprints and face data are never stored.")}</li><li>{t("সাপোর্ট শুধু মালিকের অনুমতিতে, ২৪ ঘণ্টার জন্য, দেখতে পারে।", "Support can only view, for 24 hours, with the owner's permission.")}</li></ul>
    <h2>{t("কতদিন রাখি", "How long we keep it")}</h2><p>{t("চাকরি ছাড়ার পর মালিকের ঠিক করা সময় (শুরুতে ৬ বছর) পেরোলে নাম, NID, ছবি ও মোবাইল মুছে যায়; মজুরির অঙ্ক হিসাবের জন্য থাকে। account মুছলে ৩০ দিন পর সব মুছে যায়।", "After a worker leaves, name, NID, photo and mobile are erased once the owner's chosen period (6 years by default) passes; wage totals stay. A deleted account is erased after 30 days.")}</p>
    <h2>{t("শ্রমিকের অধিকার", "A worker's rights")}</h2><p>{t("শ্রমিক নিজের তথ্যের কপি চাইতে, ভুল ঠিক করাতে ও মুছতে বলতে পারেন। কারখানার মালিককে বলুন, অথবা নিজের লিংকে 'ভুল আছে?' চেপে জানান। ১৮ বছরের কম হলে অভিভাবকের সম্মতি রাখা হয়।", "A worker can ask for a copy, a correction or erasure. Tell the factory owner or use the report button on your own link. For those under 18, the guardian's consent is recorded.")}</p>
    <h2>{t("ফোনের অনুমতি", "Phone permissions")}</h2><p>{t("ক্যামেরা শুধু QR পড়তে ও ছবি তুলতে, Bluetooth শুধু প্রিন্টারে, আর notification শুধু আপনি চাইলে। অবস্থান বা contact নেওয়া হয় না।", "The camera reads QR codes and takes photos, Bluetooth is for the printer, and notifications are optional. We never ask for location or contacts.")}</p></main>;
}
