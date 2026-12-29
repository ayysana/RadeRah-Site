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

For a quick visual preview without Docker, run `pnpm install` followed by
`pnpm dev`, then open http://localhost:3000. Features that need the API or
database, including login and the course catalog, require the full setup below.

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
pnpm build:api
pnpm db:seed      # populate the local course catalog
pnpm db:local-accounts  # create local student and admin accounts

# 5. Start these in separate terminals
pnpm dev          # public website → http://localhost:3000
pnpm dev:api      # REST API       → http://localhost:4000
```

Student login codes appear in the API terminal with the example development
configuration. Payments and SpotPlayer remain disabled until configured.
Stop each server with Ctrl+C; run `pnpm db:down` to stop PostgreSQL.

The local student signs in with `09120000001` and the code printed in the API
terminal; no SMS is sent. The local administrator is `admin.local@raderah.test`.
The account creation command prints its generated password and authenticator
secret once. In local development, after entering the admin email and password,
the API terminal prints its current six-digit code. The code changes every 30
seconds; submit the email and password again if it expires. Alternatively, add
the secret to an authenticator app.
Existing accounts are left unchanged when the command is repeated. The command
requires development mode, console OTP delivery, and a localhost database.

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
| `pnpm test:browser` | Desktop + mobile browser journeys over the real stack (`docs/browser-testing.md`) |
| `pnpm test:staging` | Production-shape staging rehearsal: built bundle + built API + production env rules |
| `pnpm db:up` / `pnpm db:down` | Start / stop the local PostgreSQL container |
| `pnpm db:generate` | Regenerate the Prisma client after schema changes |
| `pnpm db:migrate` | Create/apply a development migration |
| `pnpm db:deploy` | Apply pending migrations (CI/prod style) |
| `pnpm db:studio` | Open Prisma Studio (database browser) |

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
| `.env` | docker compose | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` |
| `apps/api/.env` | API runtime | `NODE_ENV`, `PORT`, `DATABASE_URL`, `APP_SECRET`, `OTP_DELIVERY`, `SESSION_TTL_HOURS`, `CORS_ORIGIN`, plus the SpotPlayer (`SPOTPLAYER_*`), storage (`STORAGE_*`/`S3_*`), payment (`PAYMENT_*`) and notification (`SMS_*`, `EMAIL_*`, `SMTP_*`) settings — see `apps/api/.env.example` |

The API validates its environment at boot and refuses to start on invalid
configuration (fail fast) — including a missing/short `APP_SECRET` and a
`console` OTP delivery in production. The website does not use environment
variables.

## Authentication (Phase 1)

- **Students** can sign in with a one-time password sent to their Iranian
  mobile number (any `+98`/`09xx`/Persian-digit format is normalized to
  `98XXXXXXXXXX`). OTP codes are 6 digits, valid **5 minutes**, single-use,
  hashed (HMAC-SHA256 keyed with `APP_SECRET` — raw codes are never stored),
  capped at 5 wrong attempts, and rate-limited per phone (60 s cooldown,
  5/hour) and per IP (30/hour).
- **SMS delivery** is integrated but disabled until a gateway is configured:
  with the default `OTP_DELIVERY=none`, OTP requests fail honestly;
  `OTP_DELIVERY=sms` delivers through `SMS_PROVIDER` (Kavenegar, a generic
  HTTP gateway, …); `console` is for development and rejected in production.
  See `docs/notifications.md`.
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
node --env-file-if-exists=.env dist/scripts/create-admin.js --email ops@raderah.ir --role superadmin --name "Ops"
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

### Support requests & counselling (Phase 9)

- `/contact` stores the message in `support_requests` and e-mails a copy to
  `site.supportEmail`; the team triages it under `/admin/requests`.
- Seminar pages and the counselling page create tracked requests (no payment or
  seat count is simulated in the browser); students read the team's reply in
  `/dashboard?tab=consultation`. Details: `docs/support-requests.md`.
- Existing articles can be loaded with
  `node dist/scripts/import-articles.js --dir ./content/articles` (see `docs/content.md`).

### Documentation

| Guide | Covers |
|-------|--------|
| `docs/deployment.md` | production environment, Docker Compose, TLS/reverse proxy, storage, SMS/e-mail, SpotPlayer, payments enablement, backups/restore, upgrades/rollbacks, go-live checklist |
| `docs/security.md` | security review, model and operational checklist |
| `docs/notifications.md` | SMS/OTP/e-mail providers, templates, outbox and retries |
| `docs/content.md` | files, articles, storage and the article import CLI |
| `docs/payments.md` | orders, invoices, gateways and the eNAMAD/activation path |
| `docs/spotplayer.md` | SpotPlayer integration and required configuration |
| `docs/support-requests.md` | contact form, seminar interest, counselling bookings, admin inbox |
| `docs/integration-testing.md` | two-layer integration testing: automated provider contract suites + live pre-launch smoke checks |
| `docs/browser-testing.md` | Phase 17 browser journeys (desktop + mobile) over the real stack |
| `docs/completion-audit.md` | Phase 11 completion audit: every page/button/form vs `main`, findings and fixes |

## Continuous integration

`.github/workflows/ci.yml` runs on every push/PR:

- **web**: install → typecheck → unit tests → production build
- **api**: install → Prisma generate → migrations and schema drift check →
  lint → typecheck → unit tests → build → e2e against PostgreSQL 18
- **browser**: full desktop + mobile Playwright journeys over the real stack
  (built API + Vite dev server + seeded database; login codes are read from
  the API log — see `docs/browser-testing.md`)
- **audit**: `pnpm audit` over all dependencies (dev included), failing on
  moderate, high, or critical findings

`pnpm test:browser` and `pnpm test:staging` run the same journeys (and the
production-shape staging rehearsal) locally.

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