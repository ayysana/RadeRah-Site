#!/bin/sh
# RadeRah off-box watchdog (Phase 18 — monitoring).
#
# Run from cron on the host (or any external machine) — the whole point is
# that the probe does NOT live on the server it watches:
#
#   */5 * * * * /opt/raderah/deploy/monitor.sh >>/var/log/raderah-monitor.log 2>&1
#
# Environment:
#   MONITOR_URL           base URL (default https://raderah.ir)
#   MONITOR_ALERT_WEBHOOK optional; POSTs a JSON alert here on failure
#   MONITOR_UPTIME_PING   optional; GET-pinged on every SUCCESS (dead-man's
#                         switch, e.g. healthchecks.io / Uptime-Kuma push)
#   MONITOR_BACKUP_DIR    optional; warn when the newest *.dump is older
#                         than 26h (e.g. the raderah_backups volume)
#   MONITOR_DISK_MIN_MB   optional; warn when the disk holding the backups
#                         has less free space (default 2048)
set -u

URL="${MONITOR_URL:-https://raderah.ir}"
ALERT_WEBHOOK="${MONITOR_ALERT_WEBHOOK:-}"
UPTIME_PING="${MONITOR_UPTIME_PING:-}"
BACKUP_DIR="${MONITOR_BACKUP_DIR:-}"
DISK_MIN_MB="${MONITOR_DISK_MIN_MB:-2048}"

problems=""

# One HTTP check: name, path, expected status, timeout (seconds).
check() {
  name="$1"; path="$2"; want="$3"; timeout="$4"
  code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time "$timeout" "$URL$path" 2>/dev/null || echo 000)"
  if [ "$code" != "$want" ]; then
    problems="$problems
  - $name: HTTP $code (expected $want) for $path"
  fi
}

check "website"   "/healthz"                "200" 10
check "api+db"    "/api/v1/health/ready"    "200" 10
check "public UI" "/"                      "200" 10

# TLS certificate must not be about to expire (only meaningful for https).
case "$URL" in
  https://*)
    host="$(printf '%s' "$URL" | sed 's|^https://||; s|/.*$||; s|:.*$||')"
    expiry="$(printf '' | openssl s_client -servername "$host" -connect "$host:443" 2>/dev/null \
      | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)"
    if [ -z "$expiry" ]; then
      problems="$problems
  - TLS: could not read the certificate for $host"
    else
      days="$(( ( $(date -d "$expiry" +%s 2>/dev/null || date -j -f '%b %d %H:%M:%S %Y %Z' "$expiry" +%s) - $(date +%s) ) / 86400 ))"
      [ "$days" -lt 14 ] && problems="$problems
  - TLS: certificate for $host expires in ${days} day(s) — renew now"
    fi
    ;;
esac

# Backups: the newest dump must be younger than 26 hours.
if [ -n "$BACKUP_DIR" ] && [ -d "$BACKUP_DIR" ]; then
  newest="$(find "$BACKUP_DIR" -name '*.dump' -mmin -1560 -print -quit 2>/dev/null)"
  if [ -z "$newest" ]; then
    problems="$problems
  - backups: no dump younger than 26h in $BACKUP_DIR (backup loop broken?)"
  fi
  free_mb="$(df -Pm "$BACKUP_DIR" 2>/dev/null | awk 'NR==2 {print $4}')"
  [ -n "$free_mb" ] && [ "$free_mb" -lt "$DISK_MIN_MB" ] && \
    problems="$problems
  - disk: only ${free_mb}MB free under $BACKUP_DIR"
fi

timestamp="$(date '+%Y-%m-%d %H:%M:%S %z')"
if [ -n "$problems" ]; then
  message="raderah monitor FAILURE at $timestamp:$problems"
  echo "$message"
  if [ -n "$ALERT_WEBHOOK" ]; then
    # Generic JSON webhook (Slack/Discord/Telegram bridges all accept it).
    curl -sS --max-time 10 -H 'Content-Type: application/json' \
      -d "{\"text\":\"$message\",\"message\":\"$message\"}" "$ALERT_WEBHOOK" >/dev/null 2>&1 || true
  fi
  exit 1
fi

echo "raderah monitor ok at $timestamp"
# Dead-man's switch: the monitoring service alerts when this ping STOPS.
if [ -n "$UPTIME_PING" ]; then
  curl -sS --max-time 10 "$UPTIME_PING" >/dev/null 2>&1 || true
fi
