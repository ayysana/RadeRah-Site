#!/usr/bin/env bash
# RadeRah PostgreSQL restore script.
#
# Usage:
#   ./scripts/restore-db.sh backups/raderah-20261229T120000Z.dump --yes
#
# WARNING: this replaces the contents of the target database. Stop the API
# first (docker compose -f docker-compose.prod.yml stop api) so no writes
# happen during the restore.
#
# Environment:
#   COMPOSE_FILE   docker-compose file (default: docker-compose.prod.yml)
#   DB_SERVICE     compose service name for postgres (default: db)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${REPO_ROOT}/docker-compose.prod.yml}"
DB_SERVICE="${DB_SERVICE:-db}"

if [[ $# -lt 1 ]]; then
  echo "usage: $0 <dump-file> --yes" >&2
  exit 1
fi

FILE="$1"
CONFIRM="${2:-}"

if [[ ! -f "${FILE}" ]]; then
  echo "[restore] ERROR: file not found: ${FILE}" >&2
  exit 1
fi
if [[ "${CONFIRM}" != "--yes" ]]; then
  echo "[restore] refusing to overwrite the database without --yes" >&2
  exit 1
fi

echo "[restore] restoring ${FILE} into ${DB_SERVICE}"
if docker compose -f "${COMPOSE_FILE}" ps --status running --services 2>/dev/null | grep -qx "${DB_SERVICE}"; then
  docker compose -f "${COMPOSE_FILE}" exec -T "${DB_SERVICE}" \
    sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' < "${FILE}"
elif command -v pg_restore >/dev/null 2>&1 && [[ -n "${DATABASE_URL:-}" ]]; then
  pg_restore --clean --if-exists --no-owner -d "${DATABASE_URL}" "${FILE}"
else
  echo "[restore] ERROR: no running compose db service and no local pg_restore/DATABASE_URL" >&2
  exit 1
fi

echo "[restore] done — restart the API and verify /api/v1/health/ready"
