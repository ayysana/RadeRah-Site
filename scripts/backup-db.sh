#!/usr/bin/env bash
# RadeRah PostgreSQL backup script.
#
# Usage:
#   ./scripts/backup-db.sh
#   BACKUP_DIR=/var/backups/raderah RETENTION_DAYS=30 ./scripts/backup-db.sh
#
# Environment:
#   COMPOSE_FILE   docker-compose file (default: docker-compose.prod.yml)
#   DB_SERVICE     compose service name for postgres (default: db)
#   BACKUP_DIR     output directory (default: ./backups)
#   RETENTION_DAYS delete dumps older than this many days (default: 14)
#   BACKUP_S3_BUCKET  optional S3 bucket (e.g. s3://raderah-backups) — requires aws CLI
#   POSTGRES_USER / POSTGRES_DB  read from the compose env when not exported
#
# The dump uses PostgreSQL's custom format (`pg_dump -Fc`), which is
# compressed and restorable selectively with pg_restore.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${REPO_ROOT}/docker-compose.prod.yml}"
DB_SERVICE="${DB_SERVICE:-db}"
BACKUP_DIR="${BACKUP_DIR:-${REPO_ROOT}/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

mkdir -p "${BACKUP_DIR}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="${BACKUP_DIR}/raderah-${STAMP}.dump"

# Prefer the running compose database container; fall back to a local pg_dump
# against DATABASE_URL when the stack is not containerised.
if docker compose -f "${COMPOSE_FILE}" ps --status running --services 2>/dev/null | grep -qx "${DB_SERVICE}"; then
  echo "[backup] dumping ${DB_SERVICE} via docker compose -> ${FILE}"
  docker compose -f "${COMPOSE_FILE}" exec -T "${DB_SERVICE}" \
    sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "${FILE}"
elif command -v pg_dump >/dev/null 2>&1 && [[ -n "${DATABASE_URL:-}" ]]; then
  echo "[backup] dumping DATABASE_URL via local pg_dump -> ${FILE}"
  pg_dump "${DATABASE_URL}" -Fc > "${FILE}"
else
  echo "[backup] ERROR: no running compose db service and no local pg_dump/DATABASE_URL" >&2
  exit 1
fi

if [[ ! -s "${FILE}" ]]; then
  echo "[backup] ERROR: dump is empty — aborting" >&2
  rm -f "${FILE}"
  exit 1
fi

SIZE="$(du -h "${FILE}" | cut -f1)"
echo "[backup] wrote ${FILE} (${SIZE})"

if [[ -n "${BACKUP_S3_BUCKET:-}" ]]; then
  if command -v aws >/dev/null 2>&1; then
    echo "[backup] uploading to ${BACKUP_S3_BUCKET}"
    aws s3 cp "${FILE}" "${BACKUP_S3_BUCKET%/}/$(basename "${FILE}")"
  else
    echo "[backup] WARN: BACKUP_S3_BUCKET set but aws CLI is not installed" >&2
  fi
fi

# Prune old local dumps.
find "${BACKUP_DIR}" -maxdepth 1 -name 'raderah-*.dump' -type f \
  -mtime "+${RETENTION_DAYS}" -print -delete || true

echo "[backup] done"
