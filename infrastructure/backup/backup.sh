#!/bin/sh
# No argument: one compressed dump per day to /backups, keeping the newest BACKUP_KEEP files.
# once: a single dump.   restore <file>: replaces the collections with those in the dump.
set -eu
if [ "${1:-}" = "restore" ]; then
  file="/backups/$(basename "${2:?name the file to restore}")"
  [ -s "$file" ] || { echo "no such backup: $file" >&2; exit 1; }
  mongorestore --uri "$MONGO_URI" --archive="$file" --gzip --drop --quiet
  echo "restored: $file"
  exit 0
fi
while true; do
  file="/backups/neocity-$(date -u +%Y%m%dT%H%M%SZ).archive.gz"
  if mongodump --uri "$MONGO_URI" --archive="$file.part" --gzip --quiet; then
    mv "$file.part" "$file"
    echo "backup written: $file ($(du -h "$file" | cut -f1))"
    ls -1t /backups/neocity-*.archive.gz | tail -n +"$((BACKUP_KEEP + 1))" | xargs -r rm --
    [ "${1:-}" = "once" ] && exit 0
  else
    rm -f "$file.part"
    echo "backup FAILED" >&2
    [ "${1:-}" = "once" ] && exit 1
  fi
  sleep 86400
done
