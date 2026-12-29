#!/bin/sh
# Database backup loop for the `backup` sidecar. One compressed, checksummed
# pg_dump per day (default 03:00 container time — set TZ on the host) and
# pruning of older dumps. Logs each run; never prints credentials.
set -eu

KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
HOUR="${BACKUP_HOUR:-3}"
PREFIX="${BACKUP_PREFIX:-raderah}"
export PGPASSWORD="${POSTGRES_PASSWORD}"

run_backup() {
  ts="$(date +%Y%m%d-%H%M%S)"
  out="/backups/${PREFIX}-${ts}.dump"
  # Custom format: compressed, selectable restores, verified by pg_restore --list.
  if pg_dump --host db --username "${POSTGRES_USER}" --dbname "${POSTGRES_DB}" \
        --format=custom --no-owner --no-privileges --file "${out}"; then
    pg_restore --list "${out}" >/dev/null
    sha256sum "${out}" > "${out}.sha256"
    echo "[backup] wrote ${out} ($(du -h "${out}" | cut -f1))"
    find /backups -name "${PREFIX}-*.dump" -mtime +"${KEEP_DAYS}" -delete
    find /backups -name "${PREFIX}-*.dump.sha256" -mtime +"${KEEP_DAYS}" -delete
    echo "[backup] retained the last ${KEEP_DAYS} days"
  else
    echo "[backup] FAILED at ${ts}" >&2
    rm -f "${out}"
    exit 1
  fi
}

# Run once at start so a fresh deployment has a backup immediately.
run_backup || true

while true; do
  # Portable (busybox) scheduling: wake at every top of the hour, run at BACKUP_HOUR.
  now="$(date +%s)"
  sleep $(( (now / 3600 + 1) * 3600 - now ))
  if [ "$(date +%H)" = "$(printf '%02d' "${HOUR}")" ]; then
    run_backup || true
  fi
done
