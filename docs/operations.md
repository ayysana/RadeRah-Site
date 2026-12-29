# Operations & Monitoring (Phase 8)

How to run, observe and maintain RadeRah in production.

## Processes

| Component | Image / process | Port | Notes |
| --- | --- | --- | --- |
| `db` | `postgres:18-alpine` | 5432 (internal only) | volume `raderah_pgdata` |
| `api` | `apps/api/Dockerfile` → `node dist/main.js` | 4000 (internal) | non-root `node` user |
| `web` | root `Dockerfile` → nginx | 127.0.0.1:8080 | serves SPA + proxies `/api` |
| host nginx | `deploy/nginx-host.conf` | 80/443 | TLS termination, edge rate limit |

## Health & readiness

- `GET /api/v1/health` — **liveness**: returns `{status, service, uptimeSeconds}`.
  Used by Docker `HEALTHCHECK` and load balancers.
- `GET /api/v1/health/ready` — **readiness**: checks the database
  (`SELECT 1`) and object storage (S3 config present / local dir writable).
  Returns `200` when both are `up`, otherwise `503` with
  `checks: {database, storage}` and `databaseLatencyMs`.
- Health endpoints are exempt from rate limiting and access logging.
- Docker healthchecks are defined in both images. For an external monitor,
  poll `/api/v1/health` every 30s and alert on 3 consecutive failures.

## Logging

- The API writes structured JSON access lines to stdout:
  `{"event":"http_request","method","path","status","durationMs","ip"}`.
  `4xx` are logged at `warn`, `5xx` at `error`. Query strings, bodies,
  cookies and headers are never logged.
- Error logs are redacted (`redactForLog`): connection strings, tokens, API
  keys and phone numbers are masked before they reach stdout.
- Set `LOG_LEVEL` (`debug|info|warn|error`) to control Nest logger output.
- Collect logs with Docker's `json-file` driver (default) or a shipper
  (Loki/Vector/Promtail) reading the container stdout.

## Database

- **Migrations**: `prisma migrate deploy` is the only production migration
  command. Run it as a one-off container before starting a new API image:

  ```bash
  docker compose -f docker-compose.prod.yml run --rm api \
    ./node_modules/.bin/prisma migrate deploy
  ```

- **Pooling**: each API instance opens at most `DATABASE_POOL_MAX` (default
  10) connections and waits up to `DATABASE_CONNECTION_TIMEOUT_MS` (default
  10000 ms). Size this against PostgreSQL `max_connections`.
- **Seeding**: `docker compose -f docker-compose.prod.yml run --rm api node dist/scripts/seed.js`
  seeds default categories/templates idempotently. Create the first
  superadmin with `node dist/scripts/create-admin.js` (see README).

## Backups

See [docs/backup.md](./backup.md) for the full runbook. In short:

```bash
./scripts/backup-db.sh                 # writes backups/raderah-<timestamp>.dump
./scripts/restore-db.sh <file> --yes   # destructive restore
```

Schedule the backup script with cron/systemd and copy dumps off-host
(`BACKUP_S3_BUCKET=s3://...`).

## Deploying an update

1. `git fetch && git checkout <tag/commit>` on the server.
2. `docker compose -f docker-compose.prod.yml build`
3. Run `prisma migrate deploy` (above).
4. `docker compose -f docker-compose.prod.yml up -d`
5. Verify `curl -fsS http://127.0.0.1:8080/api/v1/health/ready`.

Rollback: re-checkout the previous commit, rebuild, and `up -d`. Database
rollback requires restoring the pre-deploy dump (see backup runbook); keep
migrations backward-compatible where possible.

## Scaling notes

- The API is stateless apart from the in-process rate-limit map and
  notification retry timers. Multiple instances can run behind the edge
  proxy; move rate limiting to nginx (already configured) or a shared store.
- Storage must be S3-compatible in production so files are shared across
  instances and survive redeploys.
- Sessions live in PostgreSQL, so any instance can serve any session.

## Incident checklist

- **API not ready**: check `/api/v1/health/ready`; `checks.database` down →
  verify `db` container and `DATABASE_URL`; `checks.storage` down → verify
  S3 credentials/bucket.
- **5xx spike**: inspect `[Exceptions]` error logs (redacted) and
  `[Http]` access logs for the failing path/status.
- **Suspected abuse**: lower `RATE_LIMIT_*` values and/or tighten the nginx
  `limit_req` zones, then reload nginx.
