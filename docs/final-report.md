# RadeRah — Phases 2–10 Completion Report

Status: **complete on the working branch, not merged into `main`.**

- **Working branch:** `work/raderah-complete-platform`
- **Base:** `main` (Phase 0 + Phase 1 merged), commit `16d65b4`
- **Remote:** `git@github.com:ayysana/RadeRah-Site.git`
- **Merge policy:** nothing was merged into `main`; no pull request was
  merged; existing branches and Phase 0/1 history are untouched.

## Commits (one per phase)

| Phase | Commit | Subject |
| --- | --- | --- |
| 2 | `994f847` | phase-2: courses, categories, enrollment and student learning |
| 3 | `6e70cb6` | phase-3: SpotPlayer DRM video integration and official web player |
| 4 | `fd74124` | phase-4: educational files, S3-compatible storage and articles CMS |
| 5 | `5de4b66` | phase-5: payment system architecture, orders, invoices and checkout |
| 6 | `bbee725` | phase-6: complete admin dashboard, staff management, audit logs and settings |
| 7 | `298a541` | phase-7: notifications, SMS/email providers, Persian templates and delivery logging |
| 8 | `62f1aea` | phase-8: production security hardening, rate limiting, logging, health checks and infra |
| 9 | `e7d93b5` | phase-9: full-journey e2e, database integrity and frontend component tests |
| 10 | (branch tip) | phase-10: deployment, launch documentation and final report |

The branch was pushed to `origin` after every phase.

## Database changes & migrations

PostgreSQL via Prisma 7 (driver adapter `@prisma/adapter-pg`). Migrations in
`apps/api/prisma/migrations/`:

1. `20261227214459_init`
2. `20261228152230_phase1_identity_auth`
3. `20261228210341_phase2_courses_enrollment` — Category, Instructor, Course,
   CourseSection, Lesson, Enrollment, LessonProgress, Review
4. `20261228220828_phase3_spotplayer_licenses` — SpotPlayerLicense, license
   fields on Course
5. `20261228230000_staff_mfa_enforcement` — staff MFA enforcement
6. `20261229073721_phase4_content_files_articles` — ContentCategory,
   EducationalFile, Article
7. `20261229093519_phase5_payments_orders_invoices` — Order, OrderItem,
   Payment, Refund, Invoice
8. `20261229113309_phase6_admin_settings` — SystemSetting
9. `20261229133816_phase7_notifications` — NotificationTemplate, Notification

Integrity is enforced at the database level (verified by `database.e2e-spec.ts`):
unique `users.email`/`users.phone`, `sessions.tokenHash`, slug uniqueness on
categories/courses/articles/content-categories, one enrollment per
(user, course), one license per (user, course), unique
`orders.orderNumber`/`idempotencyKey`, `payments.authority`/`idempotencyKey`,
`invoices.orderId`/`invoiceNumber`, plus foreign keys across enrollments,
lessons, order items, payments and licenses.

## API endpoints (`/api/v1`)

**Public / student**

- `GET /health`, `GET /health/ready`
- `GET /categories`, `GET /courses`, `GET /courses/:slug`,
  `GET /courses/:slug/lessons/:lessonId`, `POST /courses/:slug/reviews`
- `GET /articles`, `GET /articles/:slug`, `GET /content/categories`,
  `GET /content/image`
- `GET /files`, `GET /files/:id`, `GET /files/:id/download-link` (POST),
  `GET /files/local-download`
- `GET /courses/:slug/lessons/:lessonId/player`, `GET /spotplayer/cookie`
- `POST /enrollments`, `GET /enrollments/me`, `GET /enrollments/me/:courseId`,
  `POST /enrollments/:courseId/progress`
- `POST /orders`, `GET /orders/me`, `GET /orders/:id`, `POST /orders/:id/pay`,
  `POST /orders/:id/cancel`, `GET /payments/status`, `GET /payments/me`,
  `GET /payments/callback/:gateway`, `GET /invoices/me`,
  `GET /invoices/:orderId`
- Auth: `POST /auth/otp/request`, `POST /auth/otp/verify`,
  `POST /auth/admin/login`, `POST /auth/mfa/recover`, `GET/PATCH /auth/me`,
  `POST /auth/logout`, `GET /auth/sessions`, `DELETE /auth/sessions/:id`,
  `POST /auth/mfa/totp/setup`, `POST /auth/mfa/totp/enable`

**Admin (RBAC: EDITOR < ADMIN < SUPERADMIN)**

- `GET /admin/stats`, `GET /admin/users`, `GET /admin/users/:id`,
  `PATCH /admin/users/:id`, `POST /admin/users/:id/revoke-sessions`
- `GET/POST /admin/staff`, `PATCH/DELETE /admin/staff/:id`
- `GET/POST /admin/categories`, `PATCH/DELETE /admin/categories/:id`
- `GET/POST /admin/instructors`, `PATCH/DELETE /admin/instructors/:id`
- `GET /admin/courses`, `GET /admin/courses/:id`, `POST /admin/courses`,
  `PATCH/DELETE /admin/courses/:id`, `POST /admin/courses/:id/publish`,
  `POST /admin/courses/:id/archive`
- `GET /admin/reviews`, `PATCH /admin/reviews/:id`
- `GET/POST /admin/enrollments`, `PATCH/DELETE /admin/enrollments/:id`
- `GET/POST /admin/files`, `GET/PATCH/DELETE /admin/files/:id`,
  `POST /admin/files/:id/publish|archive`
- `GET/POST /admin/articles`, `GET/PATCH/DELETE /admin/articles/:id`,
  `POST /admin/articles/:id/publish|archive`, `POST /admin/articles/images`
- `GET/POST /admin/content/categories`, `PATCH/DELETE /admin/content/categories/:id`
- `GET /admin/orders`, `GET /admin/orders/:id`, `GET /admin/payments`,
  `GET /admin/payments/reports`, `POST /admin/payments/:id/refund`
- `GET /admin/spotplayer/status`, `GET /admin/spotplayer/licenses`,
  `GET /admin/spotplayer/licenses/:id`, `POST /admin/spotplayer/licenses/:id/revoke|recheck`,
  `POST /admin/spotplayer/courses/:courseId/verify`
- `GET /admin/notifications/status`, `GET/PATCH /admin/notifications/templates`,
  `GET /admin/notifications`, `POST /admin/notifications/test`,
  `POST /admin/notifications/:id/retry|resend`
- `GET /admin/audit-logs`, `GET/PUT/DELETE /admin/settings/:key`

## Frontend features (Persian, RTL, existing visual identity preserved)

- Public: دوره‌ها (`/courses`, `/courses/:id`), فایل‌های آموزشی (`/files`),
  مقالات و محتوای آموزشی (`/articles`, `/articles/:slug`), سمینارها، کنکور،
  تماس.
- Learning: `/learn/:slug/:lessonId` dashboard with sections, progress,
  lesson player (official SpotPlayer web player) and file downloads.
- Account: `/login`, `/signup`, `/dashboard` (enrolled courses + progress),
  `/checkout/:slug` (order + gateway redirect), `/payment/result`.
- Admin (`/admin`): overview/stats, users, staff & roles, courses,
  categories/instructors, enrollments, files, articles & content categories,
  orders, payments & reports, video licenses, review moderation,
  notifications, audit logs, settings — all backed by live `/api/v1/admin/*`.

## Actual automated test results

Executed locally on the branch tip. Commands and outcomes:

| Command | Result |
| --- | --- |
| `pnpm --filter @raderah/api lint` | pass (oxlint, 0 warnings) |
| `pnpm --filter @raderah/api typecheck` | pass |
| `pnpm --filter @raderah/api test` | **17 files / 198 tests passed** |
| `pnpm --filter @raderah/api build` | pass |
| `E2E_DATABASE_URL=… pnpm --filter @raderah/api test:e2e` | **12 files / 109 tests passed** |
| `pnpm --filter @raderah/web typecheck` | pass |
| `pnpm --filter @raderah/web test` | **10 files / 47 tests passed** |
| `pnpm --filter @raderah/web build` | pass |
| `pnpm audit --audit-level moderate` | no known vulnerabilities |
| `prisma migrate diff --exit-code` | no drift (run in CI and locally) |

Notable suites: `full-journey.e2e-spec.ts` walks all ten user journeys
(registration → browse → enroll → pay → access → watch → download → read →
progress → admin); `database.e2e-spec.ts` verifies migrations, tables,
unique constraints and foreign keys; `smoke.e2e-spec.ts` boots the compiled
production server and checks cookie flags, Origin/CSRF and security headers.

## CI status

`.github/workflows/ci.yml` runs on `push` to `main`, `phase-**` and
`work/**`, and on pull requests: web typecheck/tests/build; API
generate → migrate → migrate-diff → lint → typecheck → unit tests → build →
e2e against PostgreSQL 18; and `pnpm audit`. Every one of these steps was
reproduced locally and passes on the branch tip. (The GitHub API was
rate-limited for anonymous queries in this environment, so the run status
should be confirmed in the Actions tab; no CI step is skipped or mocked.)

## Security findings

- Enforced server-side RBAC on every admin mutation and ownership checks on
  student resources (enrollment, orders, invoices, licenses).
- Origin validation + double-submit CSRF on all cookie-bearing mutations;
  verified by the smoke and security suites.
- Passwords (Argon2id), OTP codes (HMAC digests) and session tokens (SHA-256)
  are never stored or logged in plaintext; provider keys stay server-side.
- Helmet headers, `Secure`/`HttpOnly`/`SameSite=Lax` cookies, HSTS in
  production, explicit CORS allow-list, global input validation, upload
  magic-byte checks, signed time-limited downloads.
- Per-IP rate limiting (auth/upload/general) plus edge `limit_req`; health
  probes exempt; 429 responses include `Retry-After`.
- Redacted structured logging; global exception filter maps Prisma/body-parser
  errors to safe messages and never leaks stacks or SQL.
- Production environment validation refuses placeholders, console providers,
  the mock gateway, `CORS_ORIGIN=*` and local storage.
- `pnpm audit` reports no known vulnerabilities.

No unpatched high/critical findings were identified in this environment.

## Remaining external dependencies

These require accounts, credentials or approvals not present in the
repository. The code is complete and gated behind configuration; nothing is
simulated as if it were live.

| Dependency | Blocks | Behaviour without it |
| --- | --- | --- |
| SpotPlayer account + API key | protected lesson video | player endpoint returns 503 with a clear message |
| eNAMAD approval + gateway merchant (ZarinPal/IDPay) | online payments | checkout returns 503; gateway stays disabled |
| Kavenegar (or other) SMS key | OTP login + SMS notifications | OTP login unavailable; notifications logged as not sent |
| SMTP credentials | email notifications | email notifications skipped and logged |
| S3-compatible bucket (e.g. ArvanCloud) + keys | file/article storage | production boot is blocked (required in prod) |
| Domain, DNS, server, TLS cert | hosting | not reachable |

## Exact deployment steps

See [docs/deployment.md](./deployment.md) for the full runbook. Summary:

1. Provision the server (Docker + nginx + certbot); clone to `/opt/raderah`
   and check out the branch (or `main` once approved).
2. `cp .env.production.example .env.production` and
   `cp apps/api/.env.production.example apps/api/.env.production`; fill in
   secrets; `chmod 600` both.
3. Point `A` records for `raderah.ir`/`www.raderah.ir` at the server.
4. `docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build`.
5. `prisma migrate deploy` → `seed.js` → `create-admin.js` (one-off containers).
6. Install `deploy/nginx-host.conf` and run certbot; reload nginx.
7. Configure S3, SpotPlayer, SMS, email; keep payments off until eNAMAD.
8. Install the backup cron and the `raderah` systemd unit.
9. Walk the final checklist in docs/deployment.md (health/readiness, OTP,
   storage, SpotPlayer, payments, backups).

`./scripts/deploy.sh <ref>` performs steps 4–5 (with a readiness wait) for
updates; `./scripts/rollback.sh <ref>` reverts the app; database rollback
uses `./scripts/restore-db.sh`.

## Known limitations

- Payments and SpotPlayer remain disabled until the external credentials and
  the eNAMAD approval are supplied; the integration architecture is complete
  and activates via environment variables only.
- The in-process API rate limiter is per instance; the host nginx adds the
  edge limit, and a shared store can be plugged in for multi-instance setups.
- Seminars/bookings/reviews in the public UI still use the local demo store
  from earlier phases; the course/review backend is real, the seminar demo
  state is not yet API-backed.
- Frontend tests cover representative pages/components; not every screen has
  a dedicated component test, though every screen is exercised through the
  full-journey and feature e2e suites at the API level.
- Production images include the Prisma CLI so migrations can run in-container;
  image size can be trimmed later with a dedicated migration image if desired.
