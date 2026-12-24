#!/bin/sh
# দৈনিক backup ফাইল থেকে পুরো ব্যবস্থা ফেরায়। নতুন সার্ভারেও চলে। ব্যবহার: sh restore.sh karkhana-2026-12-24-20-00-00.bak
# আগের database ও ফাইল মোছে না, "_old" নামে সরিয়ে রাখে।
set -eu
file=${1:?backup ফাইলের নাম দিন (docker compose run --rm --entrypoint ls backup /data/backups)}
stamp=$(date -u +%Y%m%d%H%M%S)
docker compose up -d --wait db
docker compose run --rm migrate > /dev/null    # নতুন সার্ভারে user ও database বানায়
docker compose run --rm --entrypoint test backup -f "/data/backups/$file" || { echo "/data/backups/$file নেই"; exit 1; }
docker compose stop app
docker compose exec -T -u postgres db psql -v ON_ERROR_STOP=1 -q -c "ALTER DATABASE karkhana RENAME TO karkhana_old_$stamp" -c "CREATE DATABASE karkhana OWNER karkhana_owner"
docker compose run --rm --entrypoint sh backup -c "[ ! -d /data/storage ] || mv /data/storage /data/storage_old_$stamp; mkdir -p /data/storage"
docker compose run --rm backup restore "/data/backups/$file"
docker compose up -d --wait app web            # পরের migration থাকলে এখানেই বসে
docker compose exec -T app node dist/cli.js erase-again
echo "ফিরেছে। দেখে নিশ্চিত হলে আগেরটি মুছুন: database karkhana_old_$stamp, ফোল্ডার /data/storage_old_$stamp"
