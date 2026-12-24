#!/bin/sh
# database-কে শেষ দুই সপ্তাহের যেকোনো মুহূর্তে ফেরায়। ব্যবহার: sh restore-to-time.sh "2026-12-24 15:30:00+06"
# ভুল করে অনেক তথ্য মুছলে বা বদলালে লাগে। ওই সময়ের পরের সব এন্ট্রি বাদ যায়। এখনকার database মোছে না, /wal/old-…-এ রাখে।
set -eu
at=${1:?কোন সময়ে ফিরবেন, timezone-সহ লিখুন}
stamp=$(date -u +%Y%m%d%H%M%S)
docker compose exec -T -e AT="$at" db sh -c 'date -d "$AT" > /dev/null'
docker compose exec -T -u postgres db psql -qAt -c "SELECT pg_switch_wal()" > /dev/null
sleep 5
docker compose stop web app db
docker compose run --rm --no-deps -T -u root -e AT="$at" -e STAMP="$stamp" --entrypoint sh db -eu -c '
  data=/var/lib/postgresql/data; want=$(date -u -d "$AT" +%Y%m%d%H%M%S); base=
  for b in /wal/base/*; do [ "$(basename "$b")" -lt "$want" ] && base=$b; done
  [ -n "$base" ] || { echo "ওই সময়ের আগের base backup নেই"; exit 1; }
  mkdir "/wal/old-$STAMP" && cp -a "$data/." "/wal/old-$STAMP/"
  find "$data" -mindepth 1 -delete
  tar -xzf "$base/base.tar.gz" -C "$data"
  # এখনো archive না হওয়া শেষ অংশও লাগে
  mkdir -p "$data/pg_wal"; for w in "/wal/old-$STAMP"/pg_wal/0*; do [ -f "/wal/$(basename "$w")" ] || cp -p "$w" "$data/pg_wal/"; done
  { echo "restore_command = '"'"'cp /wal/%f %p'"'"'"; echo "recovery_target_time = '"'"'$AT'"'"'"; echo "recovery_target_action = promote"; } >> "$data/postgresql.auto.conf"
  touch "$data/recovery.signal"; chown -R postgres:postgres "$data"; chmod 700 "$data"
  echo "base: $base"'
docker compose up -d --wait db
n=0; until [ "$(docker compose exec -T -u postgres db psql -qAt -c 'SELECT pg_is_in_recovery()' 2>/dev/null)" = f ]; do n=$((n + 1)); [ $n -lt 600 ] || { docker compose logs --tail 30 db; exit 1; }; sleep 2; done
for k in restore_command recovery_target_time recovery_target_action; do docker compose exec -T -u postgres db psql -q -c "ALTER SYSTEM RESET $k"; done
docker compose exec -T -u postgres db psql -q -c "SELECT pg_reload_conf()" > /dev/null
docker compose up -d --wait app web
docker compose exec -T app node dist/cli.js erase-again
docker compose exec -T -u postgres db sh -s < base-backup.sh
echo "$at-এ ফিরেছে। দেখে নিশ্চিত হলে আগেরটি মুছুন: /wal/old-$stamp"
