# Security & Production Review (Phase 8)

A review of the whole platform — authentication, authorization, data
handling, infrastructure — with the fixes that came out of it. Each item
states what is in place, where it lives, and how it is tested. Nothing in
this document is aspirational: every control named here is implemented and
covered by an automated test unless explicitly marked *manual*.

## Summary

| Area | Status | Evidence |
|------|--------|----------|
| Authentication (OTP, staff password + TOTP, recovery codes) | ✅ | `auth.e2e-spec.ts` (26 tests) |
| Authorization (server-side RBAC on every sensitive route) | ✅ | `auth`, `admin`, `spotplayer`, `payments` e2e |
| Session & cookies (HttpOnly, Secure in prod, hashed tokens, revocation) | ✅ | `auth.e2e-spec.ts`, `smoke.e2e-spec.ts` |
| CSRF (Origin validation + double-submit token) | ✅ | `auth.e2e-spec.ts` |
| CORS (explicit origins; wildcard rejected in production) | ✅ | `env.validation.spec.ts` |
| Input validation (whitelist + forbid unknown fields) | ✅ | `security.e2e-spec.ts` |
| Output sanitization (article HTML) | ✅ | `sanitize.spec.ts`, `content.e2e-spec.ts` |
| File uploads (magic bytes, size, storage keys) | ✅ | `file-signature.spec.ts`, `content.e2e-spec.ts` |
| Rate limiting (per-IP, per route class, Retry-After) | ✅ **new** | `rate-limit.e2e-spec.ts` |
| Payments (atomic transitions, duplicate-charge handling, gateway disabled by default) | ✅ | `payments.e2e-spec.ts` |
| Video licenses (entitlement server-side, keys encrypted at rest) | ✅ | `spotplayer.e2e-spec.ts` |
| Secrets in logs / audit metadata | ✅ **new** | `security.e2e-spec.ts` (redaction) |
| Error responses (no stack traces / internals) | ✅ **new** | `security.e2e-spec.ts` |
| Security headers (API + website CSP) | ✅ **new** | `security.e2e-spec.ts`, `deploy/nginx.conf` |
| Production boot validation | ✅ **new** | `env.validation.spec.ts`, `smoke.e2e-spec.ts` |
| Dependency vulnerabilities | ✅ | `pnpm audit --audit-level moderate` — clean; CI job `audit` |
| Database TLS | ✅ **new** | `security.e2e-spec.ts`, `env.validation.spec.ts` |
| Backups & restore | ✅ **new** | `scripts/backup.sh`, `scripts/restore.sh`, backup sidecar |
| Docker hardening | ✅ **new** | `apps/api/Dockerfile`, `Dockerfile.web`, `docker-compose.prod.yml` |

## What the review found and fixed

### 1. Payment state transitions could race (fixed in the Phase 2–5 audit)
Two concurrent gateway callbacks for one payment could both pass a
read-then-write guard. All payment transitions (`INITIATED → VERIFIED`,
`VERIFIED → REFUNDED`) are now atomic compare-and-set updates, and a second
real charge on an already-paid order is recorded and flagged for refund
instead of being silently cancelled.

### 2. No general rate limiting
OTP routes had their own limits, but every other route was unlimited.
`createRateLimitMiddleware` now applies per-IP budgets per route class
(general / auth / uploads), answers `429` with `Retry-After`, and exempts
health probes and gateway callbacks. It is in-memory (single API instance);
nginx `limit_req` in `deploy/nginx.conf` is an independent second layer that
survives API restarts. `TRUST_PROXY` must be enabled behind the proxy so
client IPs are correct — and stays off when the API is directly exposed, so
`X-Forwarded-For` cannot be spoofed.

### 3. Errors could leak internals; audit metadata was not sanitised
A global `AllExceptionsFilter` now shapes every error: validation messages
stay, custom fields such as `mfaRequired` are preserved, and unexpected
errors return a generic Persian message with a request id while the stack
trace stays in the server log. `redact()` strips passwords, one-time codes,
tokens, hashes, cookies and auth headers from anything written to the audit
trail or to structured logs.

### 4. Request logging
`createRequestLogger` logs method, path, status, duration and client IP with
a per-request id — never bodies, query strings, headers or cookies. In
production the logger emits JSON lines (`LOG_FORMAT=json`, default) for a log
shipper to index.

### 5. Production configuration gaps
Boot-time validation now also rejects in production:
`STORAGE_DRIVER=local` (uploads on the container disk), `DATABASE_SSL=disable`
without the explicit `DATABASE_ALLOW_INSECURE=true` acknowledgement, and
`DATABASE_SSL=verify-full` without a CA file. The database connection uses
TLS according to `DATABASE_SSL` (`require` by default).

### 6. Website hardening
- Fonts are **self-hosted** (`public/fonts`): no requests to Google Fonts,
  which is unreliable from inside Iran and would otherwise widen the CSP.
- The nginx configuration sets HSTS (TLS block), `X-Content-Type-Options`,
  `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, a
  Content-Security-Policy (`'self'` plus `app.spotplayer.ir` for the official
  player), immutable caching for hashed assets, gzip, and rate limits.
- The web app is code-split per route (`React.lazy`), so the public pages do
  not download the admin panel.

### 7. Database backup and recovery
- `docker-compose.prod.yml` runs a `backup` sidecar that takes one
  compressed `pg_dump` (custom format) per day, verifies it with
  `pg_restore --list`, writes a SHA-256 checksum and prunes old dumps.
- `scripts/backup.sh` / `scripts/restore.sh` do the same from the host, with
  checksum verification, archive validation, an explicit confirmation and a
  safety copy of the current dump before replacing content.

## Security model (reference)

- **Identity.** Students: phone + one-time password (6 digits, 5 min, hashed
  with an HMAC keyed by `APP_SECRET`, 5 attempts, single use, rate limited).
  Staff: e-mail + Argon2id password + mandatory TOTP; ten single-use recovery
  codes; 5 failures lock the account for 15 minutes.
- **Sessions.** 256-bit random tokens in HttpOnly (`Secure` in production)
  `SameSite=Lax` cookies; only the SHA-256 hash is stored; revocable
  individually or all at once; `authVersion` invalidates in-flight checks.
- **Authorization.** `SessionGuard` + `RolesGuard` on every protected route;
  hierarchy STUDENT < EDITOR < ADMIN < SUPERADMIN; finer rules (who may
  manage whom, last-superadmin protection, ownership checks on enrollments,
  orders, files) live in the services and run server-side.
- **Payments.** Gateway disabled until the eNAMAD approval and real
  credentials exist; the mock gateway and sandbox mode are rejected in
  production; amounts are always read from the database, never from
  callbacks; idempotency keys on orders and payments.
- **Video.** SpotPlayer license keys are issued only through an
  entitlement-checked endpoint, encrypted at rest, never embedded in URLs,
  and revoked when the enrollment, refund or expiry ends access.
- **Files.** Uploads validated by magic bytes and size, stored under
  generated keys, downloaded through short-lived signed URLs after the
  access policy is checked.
- **Notifications.** Templates are editable but restricted to documented
  variables; one-time codes are never persisted; provider credentials exist
  only in the environment.
- **Secrets.** Only environment variables (or orchestrator secrets). No
  secret is returned by any endpoint, written to logs, stored in system
  settings, or shipped in frontend code. The admin panel shows provider
  *names* and configured flags only.

## Operational checklist

The step-by-step production procedure (environment files, TLS, providers,
backups, go-live checklist) lives in `docs/deployment.md`.

- [ ] `apps/api/.env.production` filled; `APP_SECRET`, `POSTGRES_PASSWORD`
      generated (≥ 32 random chars); file mode `600`.
- [ ] `CORS_ORIGIN` lists exactly the public origins.
- [ ] `TRUST_PROXY=true` behind the proxy; database TLS mode chosen.
- [ ] `STORAGE_DRIVER=s3` with a private bucket; the bucket is not public.
- [ ] SMS/e-mail providers configured; `OTP_DELIVERY=sms` for student login.
- [ ] Payments stay `PAYMENT_ENABLED=false` until eNAMAD + credentials.
- [ ] Backups verified once by restoring into a scratch database.
- [ ] `pnpm audit` clean (CI enforces `--audit-level moderate`).
- [ ] Host firewall: only `WEB_PORT` (and SSH) exposed; database and API ports
      are not published.

## Known limitations

- **Rate limiting and the maintenance worker are in-process.** They are
  correct for the single-instance deployment in `docker-compose.prod.yml`.
  Scaling the API to several replicas requires moving rate limiting to the
  proxy (already configured) or a shared store, and running the worker on one
  instance only.
- **The CSP directive for the SpotPlayer player is unverified against the
  live player** (no credentials were available). If the browser console
  reports a violation once enabled, add the minimal directive for
  `app.spotplayer.ir` — never `unsafe-eval` globally.
- **Docker images were not built in the development environment** (no Docker
  daemon). The Dockerfiles, compose file, nginx configuration and scripts are
  syntax-checked (`bash -n`, YAML parse) and follow the same commands as CI;
  the first deployment should run `docker compose build` and the smoke checks
  in `docs/deployment.md`.
- **Reverse-proxy headers** are trusted from exactly `TRUST_PROXY_HOPS`
  hops; if a second proxy is added in front, increase the hop count.
