# Support requests — contact form, seminar interest, counselling bookings

Everything a visitor or student sends to the team through the public website
is stored in the database first and only then forwarded by e-mail/SMS. The
admin panel is the source of truth; the mailbox is a copy.

## What is stored

Table `support_requests` (model `SupportRequest`):

| Field | Meaning |
|-------|---------|
| `kind` | `GENERAL` («تماس با ما»), `SEMINAR` (request to attend a seminar), `CONSULTATION` (counselling booking) |
| `status` | `NEW` → `READ` (being handled) → `ANSWERED` / `ARCHIVED` |
| `name`, `email`, `phone` | contact details (for students: copied from the account) |
| `subject`, `body` | the message |
| `reply` | the team's answer, shown to a signed-in student in the dashboard |
| `userId` | the student's account when the request came from a signed-in user |
| `details` | structured data: `{ seminarTitle }` or `{ counselorId, counselorName, fieldId, grade, date, time, format, quotedPrice }` |
| `ipAddress`, `userAgent`, `readAt` | triage metadata (no tracking, never shown publicly) |

## Endpoints

| Method & path | Who | Purpose |
|---------------|-----|---------|
| `POST /api/v1/contact` | public (rate-limit class `contact`) | Store a message. Body: `name`, `email?`, `phone?`, `subject`, `body`, `company` (honeypot, must be empty), `seminarTitle?`. A filled honeypot answers `{ ok: true }` and stores nothing. |
| `POST /api/v1/consultations` | STUDENT | Book a counselling slot. Body: `counselorId`, `counselorName`, `fieldId`, `grade`, `date` (`yyyy-mm-dd`, today or later), `time` (`HH:mm`), `format` (`online`/`inperson`), `note?`, `quotedPrice?`. No payment is taken — the fee is settled after the team confirms the slot. At most 3 open requests per student. |
| `GET /api/v1/consultations/mine` | STUDENT | The student's own requests with status and reply. |
| `GET /api/v1/admin/contact?status=&kind=&page=&limit=` | ADMIN | Inbox with `newCount`. |
| `PATCH /api/v1/admin/contact/:id` | ADMIN | `{ status, reply? }`. `ANSWERED` requires a reply (existing or in this request). |

## Notifications

| Template | Channel | Recipient | When |
|----------|---------|-----------|------|
| `contact.message` | e-mail | `site.supportEmail` | general message |
| `seminar.request` | e-mail | `site.supportEmail` | seminar interest |
| `consultation.requested` | e-mail | `site.supportEmail` | counselling booking |
| `consultation.received` | SMS | the student | booking acknowledged |
| `consultation.answered` | SMS | the student | the first time a request is marked `ANSWERED` |

If `site.supportEmail` is not configured the request is still stored — only the
e-mail copy is skipped. Templates are editable in the admin panel
(**اعلان‌ها و پیامک ← قالب‌های پیام**).

## Anti-abuse

- Hidden honeypot field; bots that fill it get a success response and nothing is stored.
- Dedicated rate-limit budget per client IP: `RATE_LIMIT_CONTACT_MAX` (default 5 per window).
- Input is trimmed, length-limited and validated with `whitelist` + `forbidNonWhitelisted`.
- Counselling requests require a signed-in student and are capped per account.

## Website

- `/contact` — the form; `?seminar=<title>` pre-fills the subject and sends `seminarTitle`.
- `/seminars/:id` — «درخواست شرکت در این سمینار» leads to the contact form. No
  registration, payment or seat count is simulated in the browser.
- `/konkur` — «ثبت درخواست مشاوره» creates a `CONSULTATION` request.
- `/dashboard?tab=consultation` — the student follows status and reads the reply.
- `/admin/requests` — the team's inbox with filters and the reply dialog; new
  requests are also counted on the admin overview.
