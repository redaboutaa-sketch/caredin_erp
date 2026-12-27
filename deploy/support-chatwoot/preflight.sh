#!/usr/bin/env bash
# Checks .env before anything starts. Prints what is wrong, never a value.
#
#   ./preflight.sh
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] || { echo ".env is missing: cp .env.example .env" >&2; exit 1; }
val() { grep -E "^$1=" .env | tail -n1 | cut -d= -f2- || true; }
bad=0
say() { echo "- $1" >&2; bad=1; }

[ "$(stat -c %a .env)" = "600" ] || say ".env must be readable by its owner only: chmod 600 .env"
for k in DOMAIN FRONTEND_URL TRAEFIK_NETWORK TRAEFIK_CERTRESOLVER SECRET_KEY_BASE POSTGRES_PASSWORD REDIS_PASSWORD \
  ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT; do
  [ -n "$(val "$k")" ] || say "$k is empty"
done
case "$(val DOMAIN)" in *example*) say "DOMAIN is still the example host name";; esac
[ "$(val FRONTEND_URL)" = "https://$(val DOMAIN)" ] || say "FRONTEND_URL must be https:// followed by DOMAIN"
case "$(val CHATWOOT_VERSION)" in v*-ce) ;; *) say "CHATWOOT_VERSION must be a pinned community version, for example v4.21.0-ce";; esac
for k in POSTGRES_PASSWORD REDIS_PASSWORD; do
  case "$(val "$k")" in *[!A-Za-z0-9]*) say "$k must hold letters and digits only";; esac
done
a="$(val ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY)"; b="$(val ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY)"; c="$(val ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT)"
if [ -n "$a" ] && { [ "$a" = "$b" ] || [ "$a" = "$c" ] || [ "$b" = "$c" ]; }; then say "the three ACTIVE_RECORD_ENCRYPTION values must differ"; fi
[ "${#a}" -ge 32 ] || say "ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY is too short"
[ "$(printf %s "$(val SECRET_KEY_BASE)" | wc -c)" -ge 64 ] || say "SECRET_KEY_BASE is too short"
if command -v docker >/dev/null; then
  net="$(val TRAEFIK_NETWORK)"
  [ -z "$net" ] || docker network inspect "$net" >/dev/null 2>&1 || say "Docker network \"$net\" (TRAEFIK_NETWORK) does not exist"
  docker compose config --quiet 2>/dev/null || say "docker compose config reports an error: run it to read the message"
fi
[ "$bad" = 0 ] && echo "Settings look complete." || { echo "Fix the points above, then run this again." >&2; exit 1; }
