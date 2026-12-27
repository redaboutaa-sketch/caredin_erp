#!/usr/bin/env bash
# Proves that a database backup can be restored: decrypts it, restores it into a
# throw-away PostgreSQL container and prints what it holds. It never touches the
# running installation. Run it on a machine that holds the private key (not the
# support server).
#
#   ./restore-check.sh /path/to/support-db-....dump.age /path/to/private-key.txt
set -euo pipefail
file="${1:?backup file}"; key="${2:?age private key file}"
work="$(mktemp -d)"; umask 077
cleanup() { rm -rf "$work"; [ -n "${cid:-}" ] && docker rm -f "$cid" >/dev/null 2>&1 || true; }
trap cleanup EXIT

age -d -i "$key" -o "$work/db.dump" "$file"
chmod 755 "$work"; chmod 644 "$work/db.dump"

cid="$(docker run -d -e POSTGRES_PASSWORD=scratch -v "$work:/restore:ro" pgvector/pgvector:pg16)"
# Asked over TCP on purpose: while the image initialises, a temporary server answers on the
# local socket only and then restarts.
for _ in $(seq 1 60); do docker exec "$cid" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break; sleep 1; done
docker exec "$cid" pg_restore --no-owner --no-privileges --exit-on-error -U postgres -d postgres /restore/db.dump
docker exec "$cid" psql -At -U postgres -d postgres -c "
SELECT 'accounts: ' || COUNT(*) FROM accounts;
SELECT 'agents: ' || COUNT(*) FROM users;
SELECT 'inboxes: ' || COUNT(*) FROM inboxes;
SELECT 'conversations: ' || COUNT(*) FROM conversations;
SELECT 'messages: ' || COUNT(*) || ', newest ' || COALESCE(MAX(created_at)::text, '-') FROM messages;"
echo "Restore check passed."
