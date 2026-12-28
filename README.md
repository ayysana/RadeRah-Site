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
| `pnpm test:e2e` | API e2e tests (vitest) |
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
| `apps/api/.env` | API runtime | `NODE_ENV`, `PORT`, `DATABASE_URL`, `APP_SECRET`, `OTP_DELIVERY`, `SESSION_TTL_HOURS`, `CORS_ORIGIN` |

The API validates its environment at boot and refuses to start on invalid
configuration (fail fast). The website does not use environment variables.

## Continuous integration

`.github/workflows/ci.yml` runs on every push/PR:

- **web**: install → typecheck → production build
- **api**: install → Prisma generate → lint → typecheck → unit tests → e2e
  tests → production build
- **db**: PostgreSQL 18 service → `prisma migrate deploy` → schema drift
  check (deployed database vs `schema.prisma`)
- **compose**: `docker compose up -d --wait` verifies the local stack boots
- **audit**: `pnpm audit` over all dependencies (dev included) — fails the
  pipeline on any **high or critical** finding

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
