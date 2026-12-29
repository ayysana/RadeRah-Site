# Notifications & Communication (Phase 7)

RadeRah sends transactional SMS and email notifications through a single
delivery pipeline with Persian templates, retry handling, delivery logging
and an admin dashboard. No provider credentials are ever exposed to the
browser or written to logs.

## What is implemented

| Event | Template key | Channel | Trigger |
| --- | --- | --- | --- |
| Free/admin enrollment | `enrollment_confirmed` | SMS | `EnrollmentsService.enrollFree` / `adminCreate` |
| Paid course enrollment | `enrollment_confirmed` | SMS | `PaymentsService.handleCallback` (per purchased course) |
| Payment succeeded | `payment_success` | SMS | `PaymentsService.handleCallback` |
| Payment receipt | `payment_receipt` | Email | `PaymentsService.handleCallback` |
| Payment failed/canceled | `payment_failed` | SMS | `PaymentsService.failPayment` |
| Video access granted | `course_access_granted` | SMS | `SpotplayerService.issueLicense` |
| License expired | `license_expiring` | SMS | `SpotplayerService.recheckLicense` |
| Video access revoked | `security_alert` | SMS | `SpotplayerService.revokeLicense` |
| Email changed | `security_alert` / `security_alert_email` | SMS or Email | `AuthService.updateProfile` |
| New staff account | `welcome` | Email | `AdminService.createStaff` |

OTP codes are **not** routed through the notification log: they are sent
directly by `OtpService` through the `OTP_SENDER` provider and only an
HMAC digest is stored. When `OTP_DELIVERY=sms`, the same SMS gateway is used.

## Configuration

All variables live in `apps/api/.env` (see `apps/api/.env.example`).

### SMS — Kavenegar

```env
SMS_PROVIDER=kavenegar
KAVENEGAR_API_KEY=<api key from panel.kavenegar.com>
KAVENEGAR_SENDER=10004346
# optional
KAVENEGAR_API_BASE=https://api.kavenegar.com
SMS_DEFAULT_TAG=raderah
SMS_TIMEOUT_MS=10000
```

To deliver login OTP codes by SMS as well:

```env
OTP_DELIVERY=sms
```

The integration calls `POST {KAVENEGAR_API_BASE}/v1/{API_KEY}/sms/send.json`
with `receptor`, `sender`, `message` and optional `tag`. The API key is
embedded in the URL by Kavenegar's API design, so it is never logged and
never included in thrown errors. `SMS_PROVIDER=console` logs only the masked
recipient (development only; rejected in production).

### Email — SMTP

```env
EMAIL_PROVIDER=smtp
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=no-reply@raderah.ir
SMTP_PASS=<password>
EMAIL_FROM=رَدِ راه <no-reply@raderah.ir>
```

`SMTP_USER` and `SMTP_PASS` must be set together (or both omitted for an
unauthenticated relay). `EMAIL_PROVIDER=console` is development only and is
rejected in production.

### Retry policy

```env
NOTIFICATION_MAX_ATTEMPTS=3
NOTIFICATION_RETRY_DELAY_MS=30000
NOTIFICATION_AUTO_RETRY=true
```

- Every send is recorded as a `Notification` row with `QUEUED` → `SENT`,
  `RETRYING` or `FAILED`.
- On failure, `attempts` increments, a sanitized `lastError` is stored, and
  (when `NOTIFICATION_AUTO_RETRY=true`) a background retry is scheduled with
  exponential backoff (`base × 2^(attempt-1)`, capped at 1 hour) until
  `NOTIFICATION_MAX_ATTEMPTS` is reached.
- Administrators can retry immediately (`POST /admin/notifications/:id/retry`)
  or re-send any notification (`POST /admin/notifications/:id/resend`).
- `send()` never throws to business callers: an SMS outage cannot fail an
  enrollment or a verified payment. The delivery record captures the failure.
- Auto-retry is disabled in the test environment so delivery state stays
  deterministic.

## Templates

Default Persian templates are seeded idempotently at boot
(`src/notifications/templates.ts`). Editing a template in the admin
dashboard updates the database row and is **not** overwritten on restart.
Placeholders use `{{name}}` syntax; unknown placeholders render empty and
values are stripped of control characters and capped at 300 characters.

Available placeholders by template:

- `enrollment_confirmed`, `course_access_granted`, `license_expiring`:
  `{{name}}`, `{{course}}`, `{{expiresAt}}`
- `payment_success`, `payment_failed`, `payment_receipt`:
  `{{name}}`, `{{amount}}`, `{{orderNumber}}`, `{{refId}}`
- `security_alert`, `security_alert_email`: `{{name}}`, `{{message}}`
- `welcome`: `{{name}}`

## Admin API

All endpoints require an authenticated session with role `ADMIN` or above
(`SessionGuard` + `RolesGuard`). Mutations are written to the audit log.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/admin/notifications/status` | Provider names + configured flags (no secrets) |
| `GET` | `/api/v1/admin/notifications/templates` | List templates |
| `PATCH` | `/api/v1/admin/notifications/templates/:key` | Edit subject/body/description/isActive |
| `GET` | `/api/v1/admin/notifications` | Delivery log (filters: channel, status, templateKey, search, page, limit) |
| `POST` | `/api/v1/admin/notifications/test` | Send a test SMS/email |
| `POST` | `/api/v1/admin/notifications/:id/retry` | Retry a non-sent notification |
| `POST` | `/api/v1/admin/notifications/:id/resend` | Re-send any notification |

Recipients are masked in API responses (`091***4567`, `sa***@example.com`).
The full address stays in the database so retry/resend works.

## Database

Migration: `20261229133816_phase7_notifications`.

- `notification_templates` — editable templates (`key` unique, `channel`,
  `subject`, `body`, `description`, `isActive`).
- `notifications` — one row per delivery attempt record (`channel`,
  `templateKey`, `recipient`, `subject`, `body`, `payload`, `status`,
  `attempts`, `maxAttempts`, `lastError`, `providerMessageId`, `scheduledAt`,
  `sentAt`). `userId` is `SetNull` on user deletion.

## Admin UI

`src/pages/admin/NotificationsTab.tsx` (tab «اعلان‌ها و پیام‌ها», minimum role
ADMIN) shows provider readiness, the editable template list, the delivery log
with retry/resend actions, and a test-send dialog.

## External dependencies

Real delivery requires credentials that are not part of the repository:

- Kavenegar API key + approved sender line (for SMS and OTP-by-SMS).
- SMTP host/user/password and a verified sender domain (for email).

Until these are supplied, keep `SMS_PROVIDER=none` / `EMAIL_PROVIDER=none`
(the defaults). Notifications are still recorded and shown in the admin log
with status `RETRYING`/`FAILED`, and can be retried once a provider is
configured.
