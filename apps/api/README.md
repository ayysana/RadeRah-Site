# @raderah/api

RadeRah REST API — NestJS modular monolith with PostgreSQL (Prisma 7).

## Structure

```
src/
  main.ts                 # bootstrap (port from PORT env, default 4000)
  app.module.ts           # root module: config + prisma + feature modules
  app.setup.ts            # shared app config (prefix /api, versioning v1, helmet, CORS)
  config/env.validation.ts    # class-validator based environment validation
  prisma/                     # PrismaModule + PrismaService (global)
  health/                     # health & readiness endpoints
prisma/
  schema.prisma           # database schema baseline
  migrations/            # SQL migrations
prisma.config.ts          # Prisma 7 CLI config (migration connection URL)
test/                     # e2e tests (vitest)
```

## Commands (from the API directory or via the workspace root)

| Command | Description |
| --- | --- |
| `pnpm start:dev` | Dev server with watch mode |
| `pnpm build` / `pnpm start:prod` | Production build / run compiled output |
| `pnpm lint` | oxlint (type-aware) |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` / `pnpm test:e2e` | vitest unit / e2e suites |

## Environment

Copy `.env.example` to `.env`. `DATABASE_URL` must point at your PostgreSQL
instance (see repository root `README.md` for the docker compose setup).
The process refuses to boot when the environment is invalid.

## Health endpoints

- `GET /api/v1/health` — liveness (always 200 while the process is up)
- `GET /api/v1/health/ready` — readiness; 200 with the database up, 503 when
  the `SELECT 1` round-trip through Prisma fails

## Prisma notes

- The generated client lives in `src/generated/prisma` (git-ignored);
  regenerate with `pnpm db:generate` after cloning or changing the schema.
- Prisma 7 keeps the connection URL out of `schema.prisma`: the CLI reads it
  from `prisma.config.ts` (env `DATABASE_URL`), and the runtime connects via
  the `@prisma/adapter-pg` driver adapter (see `src/prisma/prisma.service.ts`).
