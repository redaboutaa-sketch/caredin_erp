#!/usr/bin/env bash
# Proves that a backup can be restored: decrypts it, restores it into a
# throw-away PostgreSQL and prints what it holds. It never touches production.
# Run it on a machine that holds the private key (not the production server).
#
#   ./restore-check.sh /path/to/finance-hub-....dump.age /path/to/private-key.txt
#
# Default: a temporary Docker container. With PG_BIN=local it uses the local
# PostgreSQL given by SCRATCH_URL (an empty database that may be overwritten).
set -euo pipefail
file="${1:?backup file}"; key="${2:?age private key file}"
PG_IMAGE="${PG_IMAGE:-postgres:17}"
work="$(mktemp -d)"; umask 077
cleanup() { rm -rf "$work"; [ -n "${cid:-}" ] && docker rm -f "$cid" >/dev/null 2>&1 || true; }
trap cleanup EXIT

age -d -i "$key" -o "$work/db.dump" "$file"

REPORT="SELECT 'environment mark: ' || COALESCE((SELECT value FROM settings WHERE key = 'environment'), 'none');
SELECT 'migrations applied: ' || COUNT(*) FROM schema_migrations;
SELECT 'users: ' || COUNT(*) FROM users;
SELECT 'supplier invoices: ' || COUNT(*) FROM ap_invoices;
SELECT 'fee invoices: ' || COUNT(*) FROM ar_invoices;
SELECT 'bank lines: ' || COUNT(*) FROM bank_transactions;
SELECT 'journal entries: ' || COUNT(*) FROM journal_entries;
SELECT 'audit lines: ' || COUNT(*) || ', newest ' || COALESCE(MAX(at), '-') FROM audit_log;"

if [ "${PG_BIN:-docker}" = "local" ]; then
  url="${SCRATCH_URL:?SCRATCH_URL (an empty scratch database)}"
  pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error -d "$url" "$work/db.dump"
  psql -At "$url" -c "$REPORT"
else
  cid="$(docker run -d -e POSTGRES_PASSWORD=scratch -v "$work:/restore:ro" "$PG_IMAGE")"
  # Asked over TCP on purpose: while the image initialises, a temporary server answers on the
  # local socket only and then restarts.
  for _ in $(seq 1 60); do docker exec "$cid" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break; sleep 1; done
  docker exec "$cid" pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error -U postgres -d postgres /restore/db.dump
  docker exec "$cid" psql -At -U postgres -d postgres -c "$REPORT"
fi
echo "Restore check passed."
