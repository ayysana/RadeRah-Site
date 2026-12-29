# RadeRah — رَدِ راه

Persian-language educational platform: specialized courses, seminars and
counseling for Konkur students. The audience is primarily in Iran, so
infrastructure choices stay configurable and free of hard-coded assumptions
about foreign providers.

This repository is a **pnpm workspace monorepo**:

| Path | Description |
| --- | --- |
| `/` (this package, `@raderah/web`) | React + TypeScript + Vite public website (Persian, RTL) |
| `apps/api` | NestJS REST API (modular monolith) + Prisma + PostgreSQL |
| `docker-compose.yml` | Local development PostgreSQL database |
| `docker-compose.prod.yml` | Production stack (db + api + web) |
| `deploy/` | nginx configs (container + host TLS) and systemd unit |
| `scripts/` | backup / restore / deploy / rollback scripts |
| `docs/` | per-phase documentation (see [docs/README.md](docs/README.md)) |

## Prerequisites

- **Node.js ≥ 22.12** — <https://nodejs.org>
- **pnpm 12** — the exact version is pinned in `package.json`
  (`packageManager: pnpm@12.31.0`). Enable once via Corepack:
  ```bash
  corepack enable
  ```
  (or install globally: `npm i -g pnpm@12`)
- **Docker** (Docker Desktop / Engine + Compose) — only used to run the local
  PostgreSQL database; the apps themselves run on the host.

## Getting started

```bash
# 1. Install dependencies (website + API)
pnpm install

# 2. Prepare environment files
cp .env.example .env                       # PostgreSQL container credentials
cp apps/api/.env.example apps/api/.env
#    -> edit .env and apps/api/.env and make the credentials match

# 3. Start the local PostgreSQL database
pnpm db:up

# 4. Apply the database migrations and generate the Prisma client
pnpm db:generate
pnpm db:migrate

# 5. Start developing
pnpm dev          # public website → http://localhost:3000
pnpm dev:api      # REST API       → http://localhost:4000
```

### First-run checklist

- The API refuses to start with an invalid environment (missing
  `DATABASE_URL`, bad `PORT`, ...). Compare your `apps/api/.env` with
  `apps/api/.env.example`.
- `DATABASE_URL` in `apps/api/.env` must use the same user/password as
  `POSTGRES_USER`/`POSTGRES_PASSWORD` in the root `.env`.

## API health endpoints

| Endpoint | Description |
| --- | --- |
| `GET /api/v1/health` | Liveness — process is up, no dependencies checked |
| `GET /api/v1/health/ready` | Readiness — 200 when PostgreSQL answers, 503 otherwise |

```bash
curl http://localhost:4000/api/v1/health
curl http://localhost:4000/api/v1/health/ready
```

## Common commands

All commands run from the repository root:

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the website dev server (Vite, port 3000) |
| `pnpm dev:api` | Start the API in watch mode (port 4000) |
| `pnpm build` | Production build of the website |
| `pnpm build:api` | Production build of the API |
| `pnpm typecheck` | TypeScript checks (website) |
| `pnpm test` | Website unit tests (vitest) |
| `pnpm test:e2e` | API e2e tests against a real PostgreSQL (auth, sessions, server smoke) |
| `pnpm db:up` / `pnpm db:down` | Start / stop the local PostgreSQL container |
| `pnpm db:generate` | Regenerate the Prisma client after schema changes |
| `pnpm db:migrate` | Create/apply a development migration |
| `pnpm db:deploy` | Apply pending migrations (CI/prod style) |
| `pnpm db:studio` | Open Prisma Studio (database browser) |
| `pnpm --filter @raderah/api lint` | Lint the API (oxlint, type-aware) |
| `pnpm --filter @raderah/api typecheck` | TypeScript checks (API) |
| `pnpm --filter @raderah/api test` | API unit tests (vitest) |
| `pnpm --filter @raderah/api build` | Production build of the API (needed before e2e) |
| `E2E_DATABASE_URL=… pnpm --filter @raderah/api test:e2e` | Full API integration/e2e suite |

### Database

- Schema: `apps/api/prisma/schema.prisma`
- Migrations: `apps/api/prisma/migrations/`
- The generated Prisma client (`apps/api/src/generated/`) is **not committed** —
  it is rebuilt by `pnpm db:generate` (CI does this automatically).

Workflow after editing the schema:

```bash
pnpm db:generate    # regenerate the typed client
pnpm db:migrate     # create + apply a migration
```

## Environment variables

Files are git-ignored; only `*.env.example` templates are committed.

| File | Used by | Content |
| --- | --- | --- |
| `.env` | local docker compose | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` |
| `apps/api/.env` | API runtime (dev) | see `apps/api/.env.example` |
| `.env.production` | production compose | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` |
| `apps/api/.env.production` | API runtime (prod) | DB, secrets, storage, payments, SMS/email, SpotPlayer — see `apps/api/.env.production.example` |

The API validates its environment at boot and refuses to start on invalid
configuration (fail fast) — including a missing/short `APP_SECRET` and a
`console` OTP delivery in production. Production additionally requires
`STORAGE_DRIVER=s3` and rejects placeholder secrets, `CORS_ORIGIN=*`, the
mock payment gateway and sandbox mode. The website does not use environment
variables (it is served same-origin behind nginx).

## Authentication (Phase 1)

- **Students** can sign in with a one-time password sent to their Iranian
  mobile number (any `+98`/`09xx`/Persian-digit format is normalized to
  `98XXXXXXXXXX`). OTP codes are 6 digits, valid **5 minutes**, single-use,
  hashed (HMAC-SHA256 keyed with `APP_SECRET` — raw codes are never stored),
  capped at 5 wrong attempts, and rate-limited per phone (60 s cooldown,
  5/hour) and per IP (30/hour).
- **SMS delivery (Phase 7)** is implemented through configurable providers.
  Set `OTP_DELIVERY=sms` with `SMS_PROVIDER=kavenegar` (API key + sender) to
  deliver OTP codes; `console` is development-only and rejected in
  production, and the default `none` records requests without sending. The
  same provider powers course/payment/security notifications.
- **Staff** (editor/admin/superadmin) sign in with an email + Argon2id
  password and a mandatory TOTP second factor. Ten one-time recovery codes
  are issued at enrollment. Recovery requires the password and a code,
  revokes existing sessions, and permits only enrollment until a new TOTP
  factor is verified. Five failed attempts lock the account for
  15 minutes.
- **Sessions** are server-side: 256-bit random tokens delivered as HttpOnly
  (+ `Secure` in production) cookies; only their SHA-256 hash is stored.
  Sessions expire and can be revoked individually or all-at-once.
- **Security**: Origin validation + double-submit CSRF tokens on every
  state-changing request, server-side RBAC (STUDENT < EDITOR < ADMIN <
  SUPERADMIN), and an append-only audit log of security events.

### Creating the first staff account

```bash
cd apps/api
node dist/scripts/create-admin.js --email ops@raderah.ir --role superadmin --name "Ops"
# prints the generated password, TOTP secret and recovery codes ONCE —
# store them in a password manager immediately
```

The CLI also rotates credentials of an existing administrator (and revokes
their sessions) when re-run with the same email.

### Enrollment flows in the UI

- `/login` → tab **دانشجو**: phone → OTP code → dashboard (auto-registers
  first-time phones; the name is captured on `/signup`).
- `/login` → tab **کارکنان**: email + password → TOTP prompt →
  admin panel. The recovery-code path is offered on the same form.
- `RequireAuth` guards `/dashboard` and `/admin` (admin-only); expired
  sessions surface a toast and return the user to the login page.

## Continuous integration

## Platform features (Phases 2–10)

| Phase | Delivered | Docs |
| --- | --- | --- |
| 2 | Courses, categories, sections/lessons, enrollment, progress, reviews | (catalog module) |
| 3 | SpotPlayer DRM licenses + official web player | [docs/spotplayer.md](docs/spotplayer.md) |
| 4 | Educational files + S3 storage + articles CMS | [docs/content.md](docs/content.md) |
| 5 | Orders, payments, refunds, invoices (real Iranian gateways) | [docs/payments.md](docs/payments.md) |
| 6 | Admin dashboard: users, staff, RBAC, audit logs, settings | [docs/admin.md](docs/admin.md) |
| 7 | SMS/email notifications, Persian templates, retries | [docs/notifications.md](docs/notifications.md) |
| 8 | Security hardening, rate limiting, redacted logs, health, Docker/nginx | [docs/security.md](docs/security.md) · [docs/operations.md](docs/operations.md) |
| 9 | Unit, integration, e2e, database and frontend tests | [docs/testing.md](docs/testing.md) |
| 10 | Deployment, launch checklist, backups, rollback | [docs/deployment.md](docs/deployment.md) · [docs/backup.md](docs/backup.md) |

The public routes (فایل‌های آموزشی، مقالات و محتوای آموزشی، دوره‌ها) are all
backed by the real API; the admin panel reads live data from `/api/v1/admin/*`.

`.github/workflows/ci.yml` runs on every push/PR:

- **web**: install → typecheck → unit tests → production build
- **api**: install → Prisma generate → migrations and schema drift check →
  lint → typecheck → unit tests → build → e2e against PostgreSQL 18
- **audit**: `pnpm audit` over all dependencies (dev included), failing on
  moderate, high, or critical findings

## Project conventions

- **Frontend**: the public website (this package) keeps its visual design;
  feature work happens behind the API in later phases.
- **Backend**: NestJS modular monolith — each domain (health, prisma, later
  auth/content/courses) is a module under `apps/api/src/`.
- **Database**: PostgreSQL via Prisma 7 (driver adapter `@prisma/adapter-pg`).
- **Secrets**: never committed; `.env*` files are git-ignored and validated
  at API boot.

## Branch notes

- `main` additionally carries `raderah-phase-0-report-fa.md` and
  `raderah-phase-0-round2.bundle` — the Phase 0 audit report and the
  full-fidelity git bundle of the original `phase-0-foundation` history
  (commit `cb656e7`), kept as an authoritative backup.
