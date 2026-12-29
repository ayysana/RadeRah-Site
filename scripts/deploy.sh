#!/usr/bin/env bash
# RadeRah production deploy script.
#
# Usage:
#   ./scripts/deploy.sh [git-ref]
#
# Deploys the currently checked-out commit, or the given ref (branch/tag/SHA),
# to the production Docker Compose stack:
#   1. fetch + check out the target ref
#   2. build the api and web images
#   3. apply database migrations (one-off container)
#   4. recreate the stack and wait for readiness
#
# The stack uses docker-compose.prod.yml, .env.production (root) and
# apps/api/.env.production. See docs/deployment.md for the full runbook.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.production"
REF="${1:-}"

if [[ ! -f .env.production || ! -f apps/api/.env.production ]]; then
  echo "[deploy] ERROR: .env.production and apps/api/.env.production are required" >&2
  echo "[deploy] copy the .env.production.example templates first" >&2
  exit 1
fi

if [[ -n "${REF}" ]]; then
  echo "[deploy] fetching and checking out ${REF}"
  git fetch --all --tags
  git checkout "${REF}"
fi

echo "[deploy] building images"
${COMPOSE} build

echo "[deploy] applying database migrations"
${COMPOSE} run --rm --no-deps api ./node_modules/.bin/prisma migrate deploy

echo "[deploy] starting stack"
${COMPOSE} up -d

echo "[deploy] waiting for readiness"
for attempt in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:8080/api/v1/health/ready >/dev/null 2>&1; then
    echo "[deploy] API is ready"
    ${COMPOSE} ps
    exit 0
  fi
  sleep 2
done

echo "[deploy] ERROR: API did not become ready in time" >&2
${COMPOSE} logs --tail 60 api >&2 || true
exit 1
