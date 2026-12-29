#!/usr/bin/env bash
# Restore a database dump created by scripts/backup.sh or the backup sidecar.
#
#   scripts/restore.sh backups/raderah-20260101-030000.dump
#
# DANGER: this REPLACES the current database content. The script verifies the
# checksum and the archive, asks for confirmation, stops the API, restores
# into a fresh schema and restarts the API. Take a backup first
# (scripts/backup.sh) — the current dump is kept as a safety copy.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT/docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-$ROOT/.env.production}"
DUMP="${1:?usage: scripts/restore.sh <file.dump>}"
[ -f "$DUMP" ] || { echo "✗ $DUMP not found" >&2; exit 1; }

# shellcheck disable=SC1090
set -a; [ -f "$ENV_FILE" ] && . "$ENV_FILE"; set +a
: "${POSTGRES_USER:?}" ; : "${POSTGRES_DB:?}"

echo "→ checking checksum …"
if [ -f "$DUMP.sha256" ]; then
  (cd "$(dirname "$DUMP")" && sha256sum -c "$(basename "$DUMP").sha256" >/dev/null) \
    || { echo "✗ checksum mismatch — file corrupted" >&2; exit 1; }
else
  echo "  (no .sha256 next to the dump; skipping)"
fi

echo "→ checking archive …"
docker compose -f "$COMPOSE_FILE" exec -T db pg_restore --list < "$DUMP" >/dev/null \
  || { echo "✗ not a valid PostgreSQL custom-format dump" >&2; exit 1; }

read -r -p "Replace the content of database '${POSTGRES_DB}' with '${DUMP}'? Type 'restore' to continue: " answer
[ "$answer" = "restore" ] || { echo "aborted"; exit 1; }

echo "→ stopping the API …"
docker compose -f "$COMPOSE_FILE" stop api

echo "→ restoring …"
# Recreate the schema: drop objects owned by the application role, then restore.
docker compose -f "$COMPOSE_FILE" exec -T db psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;' >/dev/null
docker compose -f "$COMPOSE_FILE" exec -T db pg_restore \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  --no-owner --no-privileges --exit-on-error < "$DUMP"

echo "→ restarting the API (it verifies pending migrations) …"
docker compose -f "$COMPOSE_FILE" up -d --no-deps api
echo "✓ restored from $DUMP"
