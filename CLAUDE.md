# উৎপাদন ও মজুরি

নতুন session: আগে `docs/SPEC.md`, `docs/PROGRESS.md`, `docs/DECISIONS.md` পড়ো।

## কমান্ড
`pnpm install` · `pnpm db:setup` (local PostgreSQL-এ role, database, migration) · `pnpm dev:api` (:4000) · `pnpm dev:web` (:3000) · `pnpm test:core` · `pnpm test:api` · `pnpm test:e2e` · `pnpm typecheck` · `pnpm lint` · `pnpm seed:demo`

## ফোল্ডার
`packages/core` হিসাব (pure) · `packages/db` schema, RLS, client · `packages/ui` token ও component · `apps/api` Hono API, PDF, cron · `apps/web` Next.js static UI · `apps/mobile` Capacitor

## অপরিবর্তনীয় নিয়ম
1. টাকা integer পয়সা, রেট E4, পরিমাণ M (÷১০০০)। কোথাও float হিসাব নয়। Round শুধু `packages/core/src/number.ts`-এ।
2. `packages/core` database, ঘড়ি বা নেটওয়ার্ক ছোঁয় না।
3. Tenant টেবিল পড়া-লেখা শুধু `tenant()` transaction-এ; raw SQL-এ `factoryId` নিজে লেখো।
4. `LedgerEntry`, `StockMove`, `WorkEntry` append-only। ভুল হলে `correctsId`-সহ সংশোধনী।
5. অনুমতি `packages/core/src/access.ts`-এর ছকে; অনুমতি না থাকা তথ্য response-এই যাবে না।
6. NID, ছবি, মোবাইল encrypted; log, URL বা error-এ কখনো নয়।
7. নতুন tenant টেবিল মানে migration-এ RLS policy; `rls.test.ts` না থাকলে fail করে।
8. টেস্ট পাস করাতে টেস্ট বদলানো বা উত্তর hardcode করা নয়। না-বানানো ফিচারের মেনু নয়।
9. UI-র লেখা `t("বাংলা", "English")`, সহজ বাংলা, কী করতে হবে তা-সহ।
