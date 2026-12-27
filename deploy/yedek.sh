#!/usr/bin/env bash
# Veritabanını ve yüklenen dosyaları yedekler; 14 günden eski yedekleri siler.
# Kullanım: deploy/yedek.sh [hedef klasör]
set -euo pipefail
umask 077
cd "$(dirname "$0")"
dest="${1:-$HOME/karavan-yedek}"
stamp="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$dest"
docker compose exec -T db pg_dump -U karavan -Fc karavan > "$dest/veritabani-$stamp.dump.tmp"
docker compose exec -T api tar -C /data/storage -cz . > "$dest/dosyalar-$stamp.tar.gz.tmp"
for f in "$dest"/*-"$stamp".*.tmp; do mv "$f" "${f%.tmp}"; done
find "$dest" -type f \( -name 'veritabani-*' -o -name 'dosyalar-*' \) -mtime +14 -delete
echo "Yedek alındı: $dest ($stamp)"
