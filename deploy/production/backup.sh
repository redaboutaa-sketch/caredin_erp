#!/usr/bin/env bash
# Daily backup of the production database, independent of the provider's own
# backups. The dump is encrypted for a public key; the matching private key is
# not on this server, so a stolen backup file is unreadable.
#
#   ./backup.sh            (run from deploy/production, reads .env)
#
# Needs: age, and either Docker (default) or local PostgreSQL client tools
# (PG_BIN=local). The client tools must not be older than the server.
set -euo pipefail
cd "$(dirname "$0")"
umask 077

val() { grep -E "^$1=" "${ENV_FILE:-.env}" | tail -n1 | cut -d= -f2- || true; }
DATABASE_URL="${DATABASE_URL:-$(val DATABASE_URL)}"
RECIPIENT="${BACKUP_AGE_RECIPIENT:-$(val BACKUP_AGE_RECIPIENT)}"
DIR="${BACKUP_DIR:-$(val BACKUP_DIR)}"; DIR="${DIR:-/var/backups/finance-hub}"
KEEP="${BACKUP_KEEP_DAYS:-$(val BACKUP_KEEP_DAYS)}"; KEEP="${KEEP:-35}"
PG_IMAGE="${PG_IMAGE:-postgres:17}"

[ -n "$DATABASE_URL" ] || { echo "DATABASE_URL is not set" >&2; exit 1; }
[ -n "$RECIPIENT" ] || { echo "BACKUP_AGE_RECIPIENT is not set: refusing to write an unencrypted backup" >&2; exit 1; }
command -v age >/dev/null || { echo "age is not installed" >&2; exit 1; }

mkdir -p "$DIR"
out="$DIR/finance-hub-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
tmp="$out.partial"
trap 'rm -f "$tmp"' EXIT

dump() {
  if [ "${PG_BIN:-docker}" = "local" ]; then
    pg_dump --format=custom --no-owner --no-privileges --schema=public "$DATABASE_URL"
  else
    docker run --rm -e PGURL="$DATABASE_URL" "$PG_IMAGE" sh -c 'pg_dump --format=custom --no-owner --no-privileges --schema=public "$PGURL"'
  fi
}

dump | age -r "$RECIPIENT" -o "$tmp"
# An empty or tiny file means the dump failed half-way.
[ "$(wc -c < "$tmp")" -gt 2000 ] || { echo "The backup is suspiciously small: not kept" >&2; exit 1; }
mv "$tmp" "$out"
find "$DIR" -name 'finance-hub-*.dump.age' -mtime +"$KEEP" -delete
echo "Backup written: $out ($(wc -c < "$out") bytes)"
