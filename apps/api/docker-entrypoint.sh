#!/bin/sh
# Runs pending database migrations, then starts the API.
set -eu
cd /app/apps/api

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "[entrypoint] applying database migrations…"
  # prisma.config.ts reads DATABASE_URL from the environment (see Prisma 7 notes in README).
  pnpm exec prisma migrate deploy
  echo "[entrypoint] migrations up to date"
fi

exec node dist/main.js
