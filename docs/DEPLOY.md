# সার্ভারে বসানো

একটি সার্ভারে সব চলে: PostgreSQL 16, app (API, ওয়েব, PDF) ও Caddy (নিজে থেকে https)। ফাইল `deploy/compose.yml`। প্রতিটি বদলে GitHub-এর `deploy-check` এটি সত্যিই চালু করে, backup নেয় ও ফেরায়।

## যা লাগবে
- Ubuntu 24.04 VPS, শুরুতে ২ CPU ও ৪ GB RAM। GeckoX-এর shared hosting-এ হবে না, কারণ PostgreSQL ও Chromium লাগে।
- একটি domain বা subdomain, যার A record এই সার্ভারে। উদাহরণে `karkhana.geckox.net`; গ্রাহকের চোখে GeckoX না রাখতে চাইলে নিজস্ব domain নিন।
- backup রাখার আলাদা জায়গা (Cloudflare R2 বা যেকোনো S3)।

## প্রথমবার, এক কমান্ডে
```
curl -fsSL https://raw.githubusercontent.com/ariflinkon/factory-production-wage-management/HEAD/deploy/server.sh -o server.sh
sh server.sh karkhana.geckox.net
```
root হয়ে চালান। Docker, চাবিসহ `.env`, database, ডেমো কারখানা ও নিচের cron সব বসে। আবার চালালে শুধু নতুন version বসে। শেষে `.env`-এর কপি সার্ভারের বাইরে রাখুন, আর `GECKOX_TOOL_SECRET` GeckoX-এর `.env`-এ বসান।

## প্রথমবার, হাতে
```
curl -fsSL https://get.docker.com | sh
git clone https://github.com/ariflinkon/factory-production-wage-management karkhana && cd karkhana/deploy
cp env.example .env && chmod 600 .env
```
`.env`-এ বসান:

| নাম | কী |
|---|---|
| `SITE`, `APP_URL` | domain, আর `https://` সহ সেই ঠিকানা |
| `PG_ADMIN_PASSWORD`, `DB_*_PASSWORD` | চারটি আলাদা: `openssl rand -hex 24` |
| `DATA_KEY`, `HASH_KEY`, `BACKUP_KEY` | তিনটি আলাদা: `openssl rand -base64 32`। **কপি সার্ভারের বাইরে রাখুন। হারালে NID, ছবি, মোবাইল ও backup কেউ খুলতে পারবে না।** |
| `GECKOX_TOOL_SECRET` | `openssl rand -hex 32`; GeckoX-এর `.env`-এও একই মান |
| `APP_DOWNLOAD_URL` | Android অ্যাপ নামানোর ঠিকানা; ফাঁকা থাকলে গ্রাহক লিংক দেখে না ([MOBILE.md](MOBILE.md)) |
| `BACKUP_REMOTE`, `RCLONE_CONFIG_*` | backup-এর আলাদা জায়গা |
| `DEMO` | `1` হলে ডেমো কারখানা থাকে, প্রতি রাতে নতুন হয় |

```
docker compose up -d --build --wait app web
docker compose exec app node dist/cli.js seed        # ডেমো কারখানা
curl https://আপনার-domain/healthz                    # {"ok":true}
```
দাম বসান সুপার অ্যাডমিনে ([গাইড](guides/super-admin.md))। দাম না বসানো পর্যন্ত GeckoX-এ পণ্যটি লুকানো থাকে।

## প্রতিদিনের কাজ (cron)
`crontab -e`, সময় UTC ধরে:
```
0 20 * * *  cd ~/karkhana/deploy && docker compose run --rm -T backup run
0 21 1 * *  cd ~/karkhana/deploy && docker compose run --rm -T backup check
0 19 * * 0  cd ~/karkhana/deploy && docker compose exec -T -u postgres db sh -s < base-backup.sh
```
রাতের বাকি কাজ (মেলানো, মেয়াদ শেষের তথ্য মোছা, ডেমো) app নিজেই করে। ফেরানোর নিয়ম: [BACKUP.md](BACKUP.md)।

## নজর রাখা
- যেকোনো uptime সেবায় `https://আপনার-domain/healthz` বসান, প্রতি মিনিটে।
- `SENTRY_DSN` দিলে ভুলের রিপোর্ট যায়: শুধু ধরন, route ও ফাইলের লাইন। নাম, নম্বর বা টাকা যায় না।
- সুপার অ্যাডমিনের "সিস্টেম" পাতায় backup, ফেরানোর পরীক্ষা ও আটকে থাকা ফোন দেখা যায়। সমস্যা থাকলে প্রতিদিন সকাল ৯টায় একই রিপোর্টে সতর্কতা যায়।

## নতুন version, আর ফিরে যাওয়া
```
docker compose run --rm -T backup run
git pull && docker compose up -d --build --wait app web
```
ফিরতে: `git checkout <আগের commit>`। সেই version-এ migration থাকলে আগে শেষ migration ফেরান:
```
docker compose run --rm --entrypoint node backup scripts/migrate-down.mjs 0007_units_tv
```
যে migration-এ `down.sql` নেই (০০০১ থেকে ০০০৬, প্রথম বসানোর অংশ), তার আগে ফেরা মানে backup থেকে ফেরা।

## Staging
আলাদা সার্ভার বা আলাদা ফোল্ডার, আলাদা `.env`: `APP_ENV=staging`, নিজের `SITE`, নিজের চাবি। **আসল গ্রাহকের backup staging-এ ফেরাবেন না**; `seed` দিয়ে ডেমো কারখানা নিন।

## GeckoX-এর সঙ্গে চালু করা
License Panel-এর ১৫টি প্ল্যান ও GeckoX-এর কোড আগে থেকেই চালু। ক্রম জরুরি:
1. অ্যাপ: স্বাক্ষর করা APK বানিয়ে GeckoX অ্যাডমিনে পণ্যের Releases পাতায় প্রকাশ করুন, এখানে `APP_DOWNLOAD_URL` বসান।
2. **GeckoX-Business-Hub:** backup, তারপর `.env`-এ `KARKHANA_URL` ও `KARKHANA_TOOL_SECRET` (আমাদের `GECKOX_TOOL_SECRET`-এর সমান)।
3. আমাদের সুপার অ্যাডমিনে দাম সেভ করুন। ১০ মিনিটের মধ্যে GeckoX-এ দাম আসে। তাড়া থাকলে `php artisan geckox:tool-prices`।
4. GeckoX অ্যাডমিনে পণ্যের লেখা দেখে "চালু" করুন। login পাতা ও ইমেইল নিজে থেকেই আমাদের নাম, লোগো ও রঙে দেখায় (সুপার অ্যাডমিনের "ব্র্যান্ড" থেকে)।
5. নিজের account দিয়ে ট্রায়াল, তারপর সবচেয়ে ছোট প্যাকেজ কিনে একবার পুরো পথ দেখুন।

শ্রমিকের নতুন মাপ (যেমন ৭৫) দামের ছকে যোগ করার আগে License Panel-এ `mobile-75`, `cloud-75`, `both-75` প্ল্যান বানাতে হবে, নইলে GeckoX বিক্রি করলেও লাইসেন্স দিতে পারবে না।

## চাইলে পরে
এসব না বসালে অ্যাডমিনে "সেট করা হয়নি" লেখা থাকে, কারখানা অপশনটি দেখে না।

| `.env` | কী চালু হয় |
|---|---|
| `FCM_SERVICE_ACCOUNT` | push notification; Android build-এ `google-services.json`-ও লাগে |
| `SMS_GATEWAY_URL`, `SMS_GATEWAY_KEY` | SMS। গ্রাহকের বার্তার জন্য আলাদা account নিন, GeckoX-এর নম্বর নয় |
| `WHATSAPP_API_URL`, `WHATSAPP_API_KEY` | WhatsApp Business API |
| `SMTP_API_URL`, `SMTP_API_KEY` | ইমেইল |
| `AI_API_KEY` | AI খসড়া; এরপর সুপার অ্যাডমিনে চালু করতে হবে |

মোবাইল অ্যাপ বানানো ও প্রকাশ: [MOBILE.md](MOBILE.md)।
