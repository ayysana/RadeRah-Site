#!/usr/bin/env bash
# Database + storage backup helper for operators (runs on the host).
#
#   scripts/backup.sh                 # database dump via docker compose exec
#   BACKUP_DIR=/mnt/nas scripts/backup.sh
#
# Produces <BACKUP_DIR>/raderah-<timestamp>.dump (pg_dump custom format,
# compressed) plus a .sha256 checksum, prunes dumps older than KEEP_DAYS,
# and optionally uploads the dump with `rclone` when RCLONE_REMOTE is set
# (e.g. RCLONE_REMOTE=my-s3:raderah-backups). Never prints credentials.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT/docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-$ROOT/.env.production}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="$BACKUP_DIR/raderah-$STAMP.dump"

# shellcheck disable=SC1090
set -a; [ -f "$ENV_FILE" ] && . "$ENV_FILE"; set +a
: "${POSTGRES_USER:?POSTGRES_USER missing (set in $ENV_FILE)}"
: "${POSTGRES_DB:?POSTGRES_DB missing}"

mkdir -p "$BACKUP_DIR"
echo "→ dumping ${POSTGRES_DB} …"
# shellcheck disable=SC2029
docker compose -f "$COMPOSE_FILE" exec -T db sh -c \
  'pg_dump --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --format=custom --no-owner --no-privileges' \
  > "$OUT"
[ -s "$OUT" ] || { echo "✗ dump is empty" >&2; exit 1; }

echo "→ verifying archive …"
docker compose -f "$COMPOSE_FILE" exec -T db pg_restore --list < "$OUT" >/dev/null \
  || { echo "✗ archive is not a valid PostgreSQL custom-format dump" >&2; rm -f "$OUT"; exit 1; }
(cd "$BACKUP_DIR" && sha256sum "$(basename "$OUT")" > "$(basename "$OUT").sha256")

echo "→ pruning dumps older than ${KEEP_DAYS} days …"
find "$BACKUP_DIR" -name 'raderah-*.dump' -mtime +"$KEEP_DAYS" -delete
find "$BACKUP_DIR" -name 'raderah-*.dump.sha256' -mtime +"$KEEP_DAYS" -delete

if [ -n "${RCLONE_REMOTE:-}" ]; then
  echo "→ uploading to ${RCLONE_REMOTE%%:*} …"
  rclone copy "$OUT" "${RCLONE_REMOTE}/" >/dev/null
  rclone copy "$OUT.sha256" "${RCLONE_REMOTE}/" >/dev/null
fi

echo "✓ $(du -h "$OUT" | cut -f1) → $OUT"
