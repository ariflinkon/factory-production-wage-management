#!/bin/sh
# নতুন Ubuntu সার্ভারে সব বসায়, root হয়ে: sh server.sh karkhana.example.com
# আবার চালালে ক্ষতি নেই: .env ও database যেমন আছে থাকে, শুধু নতুন version বসে। কোনো চাবি পর্দায় বা log-এ লেখে না।
set -eu
site=${1:?"ঠিকানা দিন, যেমন: sh server.sh karkhana.example.com"}
dir=${KARKHANA_DIR:-/root/karkhana}
command -v docker > /dev/null || { curl -fsSL https://get.docker.com -o /tmp/get-docker.sh && sh /tmp/get-docker.sh; }
command -v git > /dev/null || { apt-get update && apt-get install -y git; }
[ -d "$dir" ] || git clone https://github.com/ariflinkon/factory-production-wage-management "$dir"
cd "$dir/deploy"
if [ ! -f .env ]; then
  umask 077
  cp env.example .env.new
  put() { sed -i "s|^$1=.*|$1=$2|" .env.new; }
  for k in PG_ADMIN_PASSWORD DB_OWNER_PASSWORD DB_APP_PASSWORD DB_PLATFORM_PASSWORD GECKOX_TOOL_SECRET; do put $k "$(openssl rand -hex 32)"; done
  for k in DATA_KEY HASH_KEY BACKUP_KEY; do put $k "$(openssl rand -base64 32)"; done
  put SITE "$site"; put APP_URL "https://$site"
  mv .env.new .env
  first=1
fi
chmod 600 .env
docker compose up -d --build --wait --wait-timeout 900 app web
[ -z "${first:-}" ] || docker compose exec -T app node dist/cli.js seed > /dev/null
cat > /etc/cron.d/karkhana <<C
SHELL=/bin/sh
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
0 20 * * * root cd $dir/deploy && docker compose run --rm -T backup run > /var/log/karkhana-backup.log 2>&1
0 21 1 * * root cd $dir/deploy && docker compose run --rm -T backup check > /var/log/karkhana-check.log 2>&1
0 19 * * 0 root cd $dir/deploy && docker compose exec -T -u postgres db sh -s < base-backup.sh > /var/log/karkhana-base.log 2>&1
C
chmod 644 /etc/cron.d/karkhana
docker compose ps --format '{{.Service}}: {{.Status}}'
[ -z "${first:-}" ] || echo "DATA_KEY, HASH_KEY ও BACKUP_KEY নতুন তৈরি হয়েছে। $dir/deploy/.env-এর একটি কপি এখনই সার্ভারের বাইরে নিরাপদ জায়গায় রাখুন।"
