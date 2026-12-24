# উৎপাদন ও মজুরি

বাংলাদেশের ছোট কারখানার (৫–১৫০ শ্রমিক) হাজিরা, পিসের কাজ, অগ্রিম, মজুরি, খরচ ও লাভের হিসাব। ওয়েব ও মোবাইল অ্যাপ, আলাদা বা একসাথে বিক্রি হয়। login ও subscription আসে GeckoX থেকে।

## কোন stack, কেন
GeckoX-Business-Hub হলো Laravel + MySQL। MySQL-এ row level security নেই, তাই "ভুল query লিখলেও এক কারখানা অন্যের তথ্য পাবে না" এই নিশ্চয়তা database থেকে দেওয়া যায় না। SPEC-এর শর্ত মেনে তাই নেওয়া হয়েছে **Next.js (static) + TypeScript + PostgreSQL 16 + Prisma**, আর GeckoX login ও subscription-এর জন্য আলাদা adapter (`apps/api/src/lib/geckox.ts`)। অ্যাপ Capacitor-এ, একই পাতার কোড দিয়ে।

| ফোল্ডার | কাজ |
|---|---|
| `packages/core` | টাকার হিসাব, আইন, প্যাকেজ, অনুমতি। database ছাড়া, পুরো টেস্ট করা |
| `packages/db` | schema, migration, RLS, append-only ledger |
| `apps/api` | Hono API, PDF, Excel, রাতের কাজ |
| `apps/mobile` | Capacitor: Android ও iOS, নিজের plugin (Keystore, লক, প্রিন্টার) |
| `apps/web` | ওয়েব ও অ্যাপের পাতা, সুপার অ্যাডমিন, পাবলিক পাতা |
| `e2e` | আসল ব্রাউজারের টেস্ট |

## নিজের কম্পিউটারে চালানো
লাগবে Node 22+, pnpm 10, PostgreSQL 16।
```
pnpm install
pnpm db:setup        # superuser postgres/postgres না হলে PGADMIN_URL দিন
pnpm seed:demo       # দুটি ডেমো কারখানা
pnpm build && WEB_DIR=../web/out pnpm --filter @k/api start   # http://localhost:4000
```
কোড লেখার সময়: `pnpm dev:api` ও `pnpm dev:web`। ডেমোতে ঢুকুন: `/about` পাতায় "ডেমো কারখানা চালিয়ে দেখুন"।

## টেস্ট
`pnpm test` (হিসাব ও API), `pnpm test:e2e` (ব্রাউজার), `pnpm typecheck`, `pnpm lint`।

## আরও পড়ুন
[SPEC](docs/SPEC.md) · [অগ্রগতি](docs/PROGRESS.md) · [সিদ্ধান্ত](docs/DECISIONS.md) · [প্ল্যান](docs/PLAN.md) · [database](docs/SCHEMA.md)

**চালানো:** [সার্ভারে বসানো](docs/DEPLOY.md) · [backup ও ফেরানো](docs/BACKUP.md) · [মোবাইল অ্যাপ](docs/MOBILE.md) · [Store-এর কাগজ](docs/STORE.md)

**ব্যবহার:** [সুপার অ্যাডমিন](docs/guides/super-admin.md) · [মালিক](docs/guides/owner.md) · [সুপারভাইজার](docs/guides/supervisor.md)

**অবস্থা:** [৩৭টি টেস্টের ফল](docs/test-report/README.md) · [যা বাকি ও যা মেলাতে হবে](docs/HANDOVER.md)
