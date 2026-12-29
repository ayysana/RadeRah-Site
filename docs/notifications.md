# Notifications & Communication (Phase 7)

RadeRah sends transactional Persian messages over **SMS** and **e-mail**:
one-time login codes, enrollment confirmations, purchase receipts, course
access instructions, refund notices and account-security alerts.

Everything is wired end to end. No provider credentials were available while
building, so the providers ship **disabled** (`SMS_PROVIDER=none`,
`EMAIL_PROVIDER=none`): messages are queued and recorded, delivery is
reported honestly as *not configured*, and nothing is faked.

## How it works

| Piece | Where |
|-------|-------|
| Templates (Persian, editable) | table `notification_templates`, seeded from `apps/api/src/notifications/templates.ts` |
| Outbox (one row per message) | table `notification_logs` |
| Rendering, queueing, delivery, retries | `apps/api/src/notifications/notification.service.ts` |
| SMS providers | `apps/api/src/notifications/providers/sms.provider.ts` |
| E-mail providers | `apps/api/src/notifications/providers/email.provider.ts` |
| Background worker + maintenance | `apps/api/src/jobs/` |
| Admin API | `GET/PATCH/POST /api/v1/admin/notifications…` |
| Admin UI | پنل مدیریت → «اعلان‌ها و پیامک» |

1. A business flow calls `enqueue()` (optionally inside its own database
   transaction). The template is rendered with its variables and stored as a
   `PENDING` row — the outbox. A crash between the business write and the
   send can therefore never lose a message silently.
2. The worker (every `NOTIFICATION_WORKER_INTERVAL_MS`, default 15 s) delivers
   every due row through the configured provider. The first attempt is also
   made immediately after queueing for low latency.
3. On failure the row stays `PENDING` and is retried with back-off
   (1 min → 5 min → 15 min). After `NOTIFICATION_MAX_ATTEMPTS` (default 3) it
   becomes `FAILED` with the provider error in `lastError`. A non-retryable
   error (bad number, missing recipient) fails immediately.
4. Administrators see every attempt in the admin panel and can resend any
   stored message.

### One-time codes are never stored

The `auth.otp` template has `storeBody = false`: the code is rendered in
memory, sent through the SMS provider and **not written to the database**.
Its log row records only template, recipient, status and provider id. For
the same reason OTP messages cannot be "resent" from the panel.

## Templates

| Key | Channel | Trigger | Variables |
|-----|---------|---------|-----------|
| `auth.otp` | SMS | OTP login request | `code`, `minutes` |
| `enrollment.confirmed` | SMS | free / manual enrollment | `courseTitle`, `expiry` |
| `payment.success` | SMS | verified gateway payment | `amount`, `orderNumber`, `refId` |
| `payment.failed` | SMS | failed / cancelled payment | `orderNumber` |
| `payment.refunded` | SMS | administrator refund | `amount`, `orderNumber` |
| `course.access` | EMAIL | enrollment / purchase | `name`, `courseTitle`, `expiry`, `deviceLimit` |
| `security.staff_created` | EMAIL | staff account created | `name`, `role` |
| `security.credentials_rotated` | EMAIL | password / TOTP rotation | `name`, `time` |
| `security.recovery_used` | EMAIL | staff recovery-code login | `name`, `time` |
| `security.account_disabled` | SMS | account blocked | — |

Templates can be edited in the admin panel. Only the variables listed for a
template are accepted (unknown `{{placeholders}}` are rejected), and a
disabled template stops new messages for its event. Built-in templates are
re-seeded on boot only when missing — administrator edits are never
overwritten.

Staff credentials (temporary passwords, TOTP secrets, recovery codes) are
**never** sent by e-mail: `security.staff_created` contains instructions
only; the administrator hands over the credentials shown once in the panel.

## Configuration

All settings are environment variables on the API; nothing is configurable
from the browser and no key is ever returned by an endpoint.

### SMS

| Variable | Values | Notes |
|----------|--------|-------|
| `SMS_PROVIDER` | `none` (default) · `console` · `kavenegar` · `http` | `console` is development-only and rejected in production |
| `OTP_DELIVERY` | `none` · `console` · `sms` | `sms` routes login codes through the SMS provider |
| `KAVENEGAR_API_KEY` | string | required for `kavenegar` |
| `SMS_SENDER` | string | optional approved Kavenegar sender line |
| `SMS_HTTP_URL` | URL | required for `http`; may contain `{to}` `{text}` |
| `SMS_HTTP_METHOD` | `POST` (default) · `PUT` | |
| `SMS_HTTP_HEADERS` | JSON object | e.g. `{"Authorization":"Bearer …"}` |
| `SMS_HTTP_BODY` | JSON string | e.g. `{"receptor":"{to}","message":"{text}"}`; 2xx = delivered |

**Kavenegar** (<https://kavenegar.com>): register, verify a sender number,
copy the API key from the dashboard, then set:

```dotenv
SMS_PROVIDER=kavenegar
KAVENEGAR_API_KEY=<key from panel>
OTP_DELIVERY=sms
```

**Any other Iranian gateway with a simple REST API** (Farapayamak,
MeliPayamak, SMS.ir, Ghasedak, …): use the generic `http` provider and map
its JSON fields through `SMS_HTTP_*`. Gateways that only expose SOAP need a
small adapter class in `sms.provider.ts` (implement `SmsProvider`).

### E-mail

| Variable | Values | Notes |
|----------|--------|-------|
| `EMAIL_PROVIDER` | `none` (default) · `console` · `smtp` | `console` is development-only |
| `SMTP_HOST` | hostname | required for `smtp` |
| `SMTP_PORT` | integer, default `587` | |
| `SMTP_SECURE` | boolean, default `false` | `true` for port 465 |
| `SMTP_USER` / `SMTP_PASS` | string | omitted = no authentication |
| `EMAIL_FROM` | address | default `no-reply@raderah.ir` |

Iranian hosting providers usually offer an SMTP account with the domain;
point `SMTP_*` at it and send from a domain you own (SPF/DKIM help
deliverability).

### Worker

| Variable | Default | Notes |
|----------|---------|-------|
| `NOTIFICATION_WORKER` | `true` | set `false` in tests / one-off scripts |
| `NOTIFICATION_WORKER_INTERVAL_MS` | `15000` | |
| `NOTIFICATION_MAX_ATTEMPTS` | `3` | 1–10 |
| `NOTIFICATION_TIMEOUT_MS` | `10000` | per provider call |

The worker runs inside the API process. The deployment is a single API
instance, so no distributed lock is needed; each row's status transition is
idempotent. If you scale to several API instances, put the worker on exactly
one of them (`NOTIFICATION_WORKER=false` on the others).

## Maintenance sweeps (same worker)

- Enrollments whose validity has passed become `EXPIRED`.
- Video licenses whose validity has passed become `EXPIRED` **and are revoked
  at SpotPlayer** (device slots zeroed). The documented SpotPlayer API has no
  expiry field, so this sweep is what stops an expired key in the native
  apps; see `docs/spotplayer.md`.
- Remote revocations that failed earlier (provider outage) are retried;
  `remoteRevokedAt` records when SpotPlayer confirmed the revocation.

## Admin API

| Endpoint | Role | Purpose |
|----------|------|---------|
| `GET /api/v1/admin/notifications` | ADMIN | delivery log (filters: `status`, `channel`, `templateKey`, `userId`, paging) + counts by status; recipients masked |
| `GET /api/v1/admin/notifications/status` | ADMIN | provider names / configured flags / worker state — never credentials |
| `POST /api/v1/admin/notifications/dispatch` | ADMIN | run one delivery pass manually |
| `POST /api/v1/admin/notifications/:id/resend` | ADMIN | reset and re-send a stored message |
| `GET /api/v1/admin/notifications/templates` | ADMIN | list templates |
| `PATCH /api/v1/admin/notifications/templates/:key` | ADMIN | edit title / body / enabled |
| `POST /api/v1/admin/notifications/test` | SUPERADMIN | send a sample message through the live provider |

## Tests

`apps/api/test/notifications.e2e-spec.ts` (real PostgreSQL, fake SMS
provider): enrollment/access notifications, missing-recipient handling,
purchase receipt, OTP sent without persisting the code, retry/back-off and
exhaustion, worker delivery + maintenance sweep, masked listings and RBAC,
resend rules, template editing/validation, provider status without secrets,
plus unit cases for rendering, masking and Jalali formatting.

## Remaining external dependencies

| Dependency | Needed for |
|------------|-----------|
| SMS gateway account + API key (Kavenegar or any REST gateway) | login OTPs and all SMS notifications |
| SMTP account (or `EMAIL_PROVIDER`) | e-mail notifications (access instructions, security alerts) |

Until these exist, student login still requires `OTP_DELIVERY` to be
configured; e-mail messages are recorded as `FAILED` (`not_configured`) and
can be resent once SMTP is available.
