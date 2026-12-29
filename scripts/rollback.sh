#!/usr/bin/env bash
# RadeRah rollback script.
#
# Usage:
#   ./scripts/rollback.sh <git-ref>
#
# Checks out a previous commit/tag and redeploys it. The database is NOT
# rolled back automatically — restore a pre-deploy dump with
# scripts/restore-db.sh when a migration must be reverted, and only after
# stopping the API.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

if [[ $# -lt 1 ]]; then
  echo "usage: $0 <git-ref>" >&2
  echo "list recent deploys with: git log --oneline -20" >&2
  exit 1
fi

TARGET="$1"
COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.production"

echo "[rollback] stopping api"
${COMPOSE} stop api

echo "[rollback] checking out ${TARGET}"
git fetch --all --tags
git checkout "${TARGET}"

echo "[rollback] rebuilding and restarting"
${COMPOSE} build
${COMPOSE} up -d

echo "[rollback] done. If the previous release needs an older schema, restore a"
echo "[rollback] pre-deploy dump: ./scripts/restore-db.sh <dump> --yes"
