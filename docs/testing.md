# Testing & Quality Assurance (Phase 9)

RadeRah is verified at four levels: unit tests, backend integration/e2e
tests against a real PostgreSQL database, frontend component tests, and a
single end-to-end acceptance suite that walks all ten user journeys.

## How to run

```bash
# everything the CI runs, from the repo root
pnpm --filter @raderah/api db:generate
pnpm --filter @raderah/api db:deploy            # requires DATABASE_URL
pnpm --filter @raderah/api lint
pnpm --filter @raderah/api typecheck
pnpm --filter @raderah/api test                 # unit tests
pnpm --filter @raderah/api build                # e2e boots dist/main.js
E2E_DATABASE_URL=postgresql://…/raderah_e2e pnpm --filter @raderah/api test:e2e

pnpm --filter @raderah/web typecheck
pnpm --filter @raderah/web test                 # frontend component tests
pnpm --filter @raderah/web build
pnpm audit --audit-level moderate
```

The e2e global setup (`apps/api/test/global-setup.ts`) applies every Prisma
migration to the test database before the suites run. `apps/api/test/setup-env.ts`
sets safe defaults (mock payment gateway, `SMS_PROVIDER=none`,
`EMAIL_PROVIDER=none`, rate limiting off) so suites are deterministic.

## Unit tests (API)

Run with `pnpm --filter @raderah/api test`. Notable files:

- `src/config/env.validation.spec.ts` — config guardrails and coercion.
- `src/common/logging/redact.spec.ts` — log redaction.
- `src/common/security/rate-limit.middleware.spec.ts` — buckets, headers, 429.
- `src/common/filters/all-exceptions.filter.spec.ts` — safe error mapping.
- `src/common/phone.spec.ts`, `src/common/crypto.spec.ts`,
  `src/common/slug.spec.ts` — utilities.
- `src/notifications/templates.spec.ts`, provider specs — Persian templates
  and provider parsing.
- `src/payments/gateways/gateways.spec.ts` — gateway payload mapping.
- `src/health/*.spec.ts`, `src/auth/otp-sender.spec.ts` — health and OTP.

## Backend integration & e2e tests

Run with `pnpm --filter @raderah/api test:e2e` (after `build`). Each suite
boots the real Nest app against PostgreSQL and drives it over HTTP:

| Suite | Covers |
| --- | --- |
| `auth.e2e-spec.ts` | OTP, sessions, CSRF/Origin, MFA, account security |
| `catalog.e2e-spec.ts` | categories, courses, sections, enrollment, progress |
| `spotplayer.e2e-spec.ts` | license issue/reuse/revoke, player access, RDK cookie |
| `content.e2e-spec.ts` | file upload/publish/signed download, articles/SEO |
| `payments.e2e-spec.ts` | order/idempotency, mock gateway, invoice, refund |
| `admin.e2e-spec.ts` | RBAC, staff, settings, audit logs, stats |
| `notifications.e2e-spec.ts` | templates, delivery, retry/resend, masking |
| `database.e2e-spec.ts` | migrations applied, tables, unique + FK constraints |
| `security.e2e-spec.ts` | headers, CSRF, upload magic bytes, 404/500 shape |
| `health.e2e-spec.ts` | liveness/readiness (db + storage) |
| `smoke.e2e-spec.ts` | compiled production server: cookie flags, CSRF, headers |
| `full-journey.e2e-spec.ts` | the ten journeys below, in order |

## End-to-end user journeys (`full-journey.e2e-spec.ts`)

1. Student registration and OTP login (plus a second student for isolation).
2. Admin builds a catalog: category, free + paid courses, sections, lessons.
3. Student browses categories and published courses.
4. Student enrolls in the free course and sees it on the dashboard.
5. Student buys the paid course through the mock gateway and gets access.
6. Student accesses authorized content; another student is denied (403).
7. Student watches an authorized SpotPlayer lesson; preview lessons stay open.
8. Admin uploads an educational file; student downloads it via a signed link.
9. Admin publishes an article; student reads it (sanitized HTML).
10. Student progress is persisted; admin manages users, enrollments, orders,
    payments, reports, content and video licenses.

## Frontend tests

Run with `pnpm --filter @raderah/web test` (Vitest + Testing Library + jsdom).

- `src/lib/*.spec.ts` — request/CSRF handling and every API client.
- `src/pages/Courses.spec.tsx` — loading/success/empty/error, filter refetch.
- `src/pages/Articles.spec.tsx` — list, empty and error states.
- `src/components/LessonPlayer.spec.tsx` — player states and the guarantee that
  the license key is never rendered into the DOM.
- `src/pages/admin/NotificationsTab.spec.tsx` — status, templates, delivery
  log, test send and template save against mocked endpoints.

## Database & migration checks

`database.e2e-spec.ts` asserts every migration is applied (none failed or
rolled back), all expected tables exist, the unique constraints that prevent
duplicates are present (users, sessions, slug uniqueness, enrollment/order/
payment/license idempotency) and the core foreign keys are enforced. CI also
runs `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`
to prove the migrations and schema are in sync.

## CI

`.github/workflows/ci.yml` runs, on every push and pull request:

- **web**: install, typecheck, tests, production build.
- **api**: install, `prisma generate`, `prisma migrate deploy`, migrate diff,
  lint, typecheck, unit tests, build, e2e tests (against a Postgres service).
- **audit**: `pnpm audit --audit-level moderate`.

## Explicitly not faked

The payment gateway is the deterministic `MockGateway` in tests only and is
rejected by environment validation in production. SpotPlayer is exercised
through a fake client that implements the same interface; the real client is
used whenever `SPOTPLAYER_ENABLED=true`. Tests never assert a real external
provider call succeeded.
