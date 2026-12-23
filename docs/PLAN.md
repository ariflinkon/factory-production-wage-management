# প্ল্যান

## Stack
| স্তর | বাছাই | কারণ |
|---|---|---|
| UI | Next.js 16 static export, React 19 | একই build ওয়েব ও Capacitor অ্যাপে চলে; Server Action নেই |
| API | Hono + zod, Node 22 | আলাদা API, ছোট ও দ্রুত |
| Database | PostgreSQL 16 + Prisma 7 | Row Level Security লাগবে; GeckoX-এর MySQL-এ তা নেই |
| হিসাব | `packages/core`, pure TypeScript | ওয়েব, অ্যাপ ও সার্ভার একই কোড চালায় |
| মোবাইল | Capacitor 9 | একই codebase |
| PDF ও thermal | Chromium | বাংলা যুক্তাক্ষর ঠিক থাকে |

GeckoX-এর ওয়েবসাইট Laravel 13 + MySQL, license panel PHP + MySQL। Transaction আছে, কিন্তু database স্তরে tenant আলাদা রাখা (RLS) নেই, আর একই হিসাব ফোনে চালানো যায় না। তাই SPEC-এর দ্বিতীয় পথ নেওয়া হলো।

## GeckoX-এর সঙ্গে যোগ
GeckoX-এ "online tools" চুক্তি আগেই আছে (`docs/online-tools.md`, GeckoX-Business-Hub)। আমরা তার একটি tool: `geckox-karkhana`।
- Login: `/tools/{code}/open` → এক বারের code → আমাদের সার্ভার signed call-এ account ও access পায়। Google, Facebook ও ইমেইল তিনটিই GeckoX-এর পেজে।
- Subscription: একই উত্তরের `access` ও `entitlements`; প্যাকেজের ধরন ও শ্রমিকের সীমা entitlements-এ।
- দুই GeckoX repo-তে যা লাগবে তা আলাদা branch-এ থাকবে, live-এ নয়।

## Database
সব টেবিলে `factoryId` ও RLS (ENABLE (টেবিলের মালিক শুধু migration ও backup-এ, চলমান app-এ নয়))। App চলে `karkhana_app` user দিয়ে (NOBYPASSRLS, টেবিলের মালিক নয়)। Login ও সুপার অ্যাডমিনের জন্য আলাদা `karkhana_platform` user, যে শুধু প্ল্যাটফর্মের টেবিল দেখে, শ্রমিক বা মজুরি নয়।
টাকা একটি append-only `LedgerEntry`-তে (মজুরি, অগ্রিম, ক্যাশ, পার্টি), মাল `StockMove`-এ। মোছা ও অঙ্ক বদলানো database trigger দিয়েই বন্ধ। টেবিলের তালিকা: [SCHEMA.md](SCHEMA.md)।

## ঝুঁকি
1. GeckoX এখন Hostinger-এ; সেখানে PostgreSQL ও Chromium চলে কি না তা প্ল্যানের ওপর নির্ভর করে। VPS বা managed PostgreSQL লাগবে।
2. Android SDK এই পরিবেশ থেকে নামানো যায় না (`dl.google.com` বন্ধ)। অনুমতি বা GitHub Actions দিয়ে build হবে।
3. শ্রম আইনের কয়েকটি ডিফল্ট আইনজীবী দিয়ে মেলাতে হবে (DECISIONS.md)।
4. Bluetooth প্রিন্টার, বায়োমেট্রিক মেশিন ও কম দামের ফোন আসল ডিভাইসে দেখা বাকি থাকবে।

## মালিকের কাছে যা লাগবে
সার্ভার (VPS/PostgreSQL) ও domain, GeckoX-এর দুই `.env`-এ একটি shared secret, FCM ও Apple account, Android signing key, SMS/WhatsApp/Email gateway-র তথ্য (চাইলে), দামের ছক, সাপোর্ট নম্বর।
