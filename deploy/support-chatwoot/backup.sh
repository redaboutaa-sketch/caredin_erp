#!/usr/bin/env bash
# Daily backup of the Chatwoot trial: the database and the uploaded files.
# Both are encrypted for a public key; the matching private key is not on this
# server, so a stolen backup file is unreadable.
#
#   ./backup.sh            (run from this folder, reads .env)
#
# Needs: age, Docker, and the stack running.
set -euo pipefail
cd "$(dirname "$0")"
umask 077

val() { grep -E "^$1=" "${ENV_FILE:-.env}" | tail -n1 | cut -d= -f2- || true; }
RECIPIENT="${BACKUP_AGE_RECIPIENT:-$(val BACKUP_AGE_RECIPIENT)}"
DIR="${BACKUP_DIR:-$(val BACKUP_DIR)}"; DIR="${DIR:-/var/backups/caredin-support}"
KEEP="${BACKUP_KEEP_DAYS:-$(val BACKUP_KEEP_DAYS)}"; KEEP="${KEEP:-35}"

[ -n "$RECIPIENT" ] || { echo "BACKUP_AGE_RECIPIENT is not set: refusing to write an unencrypted backup" >&2; exit 1; }
command -v age >/dev/null || { echo "age is not installed" >&2; exit 1; }

mkdir -p "$DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
db="$DIR/support-db-$stamp.dump.age"
files="$DIR/support-files-$stamp.tar.age"
trap 'rm -f "$db.partial" "$files.partial"' EXIT

docker compose exec -T postgres pg_dump -U postgres --format=custom --no-owner --no-privileges chatwoot \
  | age -r "$RECIPIENT" -o "$db.partial"
# An empty or tiny file means the dump failed half-way.
[ "$(wc -c < "$db.partial")" -gt 2000 ] || { echo "The database backup is suspiciously small: not kept" >&2; exit 1; }

docker run --rm -v caredin-support-storage:/storage:ro alpine:3 tar -C /storage -cf - . \
  | age -r "$RECIPIENT" -o "$files.partial"

mv "$db.partial" "$db"; mv "$files.partial" "$files"
find "$DIR" -name 'support-*.age' -mtime +"$KEEP" -delete
echo "Backup written: $db ($(wc -c < "$db") bytes), $files ($(wc -c < "$files") bytes)"
