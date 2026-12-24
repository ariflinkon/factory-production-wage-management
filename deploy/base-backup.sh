#!/bin/sh
# সপ্তাহে একবার: docker compose exec -T -u postgres db sh -s < base-backup.sh
# WAL-এর সঙ্গে মিলে শেষ দুই সপ্তাহের যেকোনো মিনিটে ফেরা যায়। দুটির বেশি পুরোনো কপি ও তার WAL মোছে।
set -eu
to=/wal/base/$(date -u +%Y%m%d%H%M%S)
mkdir -p /wal/base
pg_basebackup -U postgres -D "$to" -Ft -z -X none --checkpoint=fast
ls -1d /wal/base/* | sort -r | tail -n +3 | while read -r old; do rm -rf "$old"; done
keep=$(ls -1 /wal/*.backup 2>/dev/null | sort -r | sed -n 2p)
[ -z "$keep" ] || pg_archivecleanup /wal "$(basename "$keep")"
echo "base backup: $to"
