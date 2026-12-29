# Production Security (Phase 8)

This document describes the security controls implemented across the
RadeRah API, web app and deployment stack, and the checks that verify them.

## Authentication & sessions

- **Passwords** are hashed with Argon2id (`@node-rs/argon2`, memory 19 MiB,
  time cost 2, parallelism 1). Plaintext passwords are never stored or logged.
- **Sessions** are opaque random tokens stored server-side (`Session` table);
  only a SHA-256 hash is persisted. The browser holds an `HttpOnly`,
  `SameSite=Lax`, `Secure` (production) cookie with `Priority=High`. Logout
  and password/email changes revoke sessions server-side.
- **Staff MFA** uses TOTP; the secret is encrypted at rest with `APP_SECRET`.
  Recovery codes are stored hashed.
- **OTPs** are stored only as HMAC digests with an expiry and attempt
  counter. `OTP_DELIVERY=console` and placeholder SMS keys are rejected in
  production.
- **CSRF / Origin**: every state-changing request carrying a session cookie
  must present an allowed `Origin` **and** an `X-CSRF-Token` header matching
  the `raderah_csrf` cookie (double-submit). Login/OTP requests are protected
  by the Origin check. See `src/common/security/security.middleware.ts`.
- **RBAC**: roles are `STUDENT < EDITOR < ADMIN < SUPERADMIN`. Every
  privileged controller uses `SessionGuard` + `RolesGuard` with `@Roles(...)`;
  ownership checks (e.g. enrollment, orders, licenses) run in the services.

## Transport & headers

- **HTTPS** is terminated by the host nginx proxy (`deploy/nginx-host.conf`)
  with TLS 1.2/1.3 and HTTP→HTTPS redirect. In production the API sends
  `Strict-Transport-Security: max-age=31536000; includeSubDomains`.
- **Helmet** sets `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`,
  `Cross-Origin-Resource-Policy: cross-origin` (so the web origin can load
  uploaded images) and a locked-down CSP
  (`default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`)
  for API responses.
- **CORS** is an explicit allow-list (`CORS_ORIGIN`); `*` is rejected in
  production. Credentials are allowed only for listed origins.
- **Cookies** are `HttpOnly`, `SameSite=Lax` and `Secure` in production.

## Rate limiting & abuse protection

- An in-process fixed-window limiter (`src/common/security/rate-limit.middleware.ts`)
  buckets requests per client IP: **auth** (20/min), **uploads** (30/min) and
  **general** (300/min) by default. Health probes and `OPTIONS` are exempt.
  Responses include `X-RateLimit-*`; `429` responses include `Retry-After`
  and a Persian message.
- `TRUST_PROXY` must be set behind a reverse proxy so `req.ip` is the real
  client address (otherwise every request shares the proxy IP).
- The host nginx config adds a second edge limit (`limit_req`) for auth and
  general traffic. For multiple API instances, use the edge limit or a
  shared store; the in-process map is per instance.
- OTP endpoints additionally enforce per-phone and per-IP windows in
  `OtpService`.

## Input validation & sanitization

- A global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`)
  rejects unknown fields and coerces DTO types. DTOs use `class-validator`.
- HTML in articles is sanitized server-side (`src/common/sanitize.ts`) before
  storage. Article bodies are rendered as sanitized HTML.
- File uploads are checked by extension **and** magic bytes
  (`src/common/file-signature.ts`), size-limited per type, and stored with
  generated keys (never the client filename).
- Download links are time-limited signed URLs (S3 presigned or HMAC-signed
  local URLs); local storage rejects path traversal.

## Error handling & logging

- `AllExceptionsFilter` keeps `HttpException` bodies, maps known Prisma
  (`P2002`, `P2025`, `P2003/P2014`) and body-parser errors to safe 4xx
  responses, and turns anything else into a generic Persian 500 — stacks,
  SQL and file paths never reach clients.
- All server logs pass through `redactForLog` (`src/common/logging/redact.ts`):
  PostgreSQL credentials, bearer tokens, `password=`/`token=`/`api_key=`
  pairs, long opaque tokens and Iranian mobile numbers are masked.
- Access logs (`request-logger.middleware.ts`) record method, path (no query),
  status, duration and IP — never bodies, cookies or headers.
- `LOG_LEVEL` controls Nest logger verbosity (`debug|info|warn|error`).

## Secrets & configuration

- Secrets live in `apps/api/.env` (dev) and `apps/api/.env.production`
  (server only, `chmod 600`, never committed). Templates are
  `.env.example`, `.env.production.example` and
  `apps/api/.env.production.example`.
- Production validation refuses to boot with placeholder secrets
  (`change-me-*`), `APP_SECRET` < 32 chars, console providers, the mock
  payment gateway, `PAYMENT_SANDBOX=true`, `SPOTPLAYER_TEST_LICENSE=true`,
  `CORS_ORIGIN=*` or local storage.
- SpotPlayer, payment, SMS, email and S3 credentials are used server-side
  only; none are exposed to the browser bundle.

## Database

- The database is never published on a host port in
  `docker-compose.prod.yml`; it is reachable only on the internal compose
  network.
- The API uses parameterized Prisma queries and a bounded connection pool
  (`DATABASE_POOL_MAX`, `DATABASE_CONNECTION_TIMEOUT_MS`).
- Migrations run with `prisma migrate deploy`; CI verifies the schema and
  migrations are in sync (`prisma migrate diff --exit-code`).

## Dependency & supply-chain checks

- CI runs `pnpm audit --audit-level moderate`, lint, typecheck, unit tests,
  build, migration diff and the full e2e suite.
- The production images install from the frozen lockfile
  (`pnpm install --frozen-lockfile`) and run as the non-root `node` user.

## Verification

Automated coverage for these controls:

- `src/common/logging/redact.spec.ts` — log redaction.
- `src/common/security/rate-limit.middleware.spec.ts` — buckets, headers, 429.
- `src/common/filters/all-exceptions.filter.spec.ts` — safe error mapping.
- `src/config/env.validation.spec.ts` — production guardrails.
- `test/smoke.e2e-spec.ts` — real production process: cookie flags, Origin +
  CSRF, session revocation, security headers, rate-limit headers.
- `test/security.e2e-spec.ts` — headers, CSRF, upload rejection, path traversal.

## Known limitations

- The in-process rate limiter is per instance; multi-instance deployments
  should rely on the edge limiter or a shared store.
- Payment and SpotPlayer activation depend on external credentials and
  approvals (eNAMAD, gateway merchant, SpotPlayer API key).
