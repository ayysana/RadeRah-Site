# Admin dashboard (Phase 6)

The admin panel lives at `/#/admin` and is backed entirely by real API
endpoints. Every sensitive operation is authorized server-side with
`SessionGuard` + `RolesGuard`; the UI only hides controls the actor's role
cannot use.

## Roles and permissions

Roles are ordered `STUDENT < EDITOR < ADMIN < SUPERADMIN`. A route marked
`@Roles(Role.ADMIN)` is open to `ADMIN` and `SUPERADMIN`; `@Roles(Role.EDITOR)`
is open to `EDITOR`, `ADMIN` and `SUPERADMIN`.

| Capability | EDITOR | ADMIN | SUPERADMIN |
| --- | :-: | :-: | :-: |
| Overview statistics | — | ✓ | ✓ |
| Students: list / inspect / edit / disable / revoke sessions | — | ✓ | ✓ |
| Change a user's role | — | — | ✓ |
| Staff: list / create editor / edit / disable | — | ✓ | ✓ |
| Staff: create admin, change roles, delete | — | — | ✓ |
| Courses / instructors / reviews / articles / files / content categories | ✓ | ✓ | ✓ |
| Course / content categories, enrollments, payments, licenses | — | ✓ | ✓ |
| Audit logs and system settings | — | ✓ | ✓ |

Guard rails enforced in `AdminService`:

- Only `SUPERADMIN` can change roles, create `ADMIN`/`SUPERADMIN`, or delete
  staff.
- Nobody can change their own role, disable their own account, or delete their
  own account.
- The last active `SUPERADMIN` can never be demoted, disabled or deleted.
- Changing a role or disabling an account increments `authVersion` and revokes
  all open sessions in the same transaction.

## Endpoints

All routes are under `/api/v1` and require an authenticated session.

| Method | Path | Role | Purpose |
| --- | --- | --- | --- |
| GET | `/admin/stats` | ADMIN | Real counts: users by role, courses by status, enrollments, paid revenue, pending orders, articles, files, licenses, recent orders/users/audit. |
| GET | `/admin/users` | ADMIN | Paginated students/users with `role`, `status`, `search` filters. |
| GET | `/admin/users/:id` | ADMIN | User detail with enrollments and orders. |
| PATCH | `/admin/users/:id` | ADMIN | Update profile, status; role only for SUPERADMIN. |
| POST | `/admin/users/:id/revoke-sessions` | ADMIN | Revoke all sessions for a user. |
| GET | `/admin/staff` | ADMIN | Paginated staff (`EDITOR`/`ADMIN`/`SUPERADMIN`). |
| POST | `/admin/staff` | ADMIN | Create staff; returns one-time credentials. |
| PATCH | `/admin/staff/:id` | ADMIN | Update staff role/status/name. |
| DELETE | `/admin/staff/:id` | SUPERADMIN | Delete a staff account. |
| GET | `/admin/audit-logs` | ADMIN | Paginated audit log with `action`, `userId`, `from`, `to` filters. |
| GET | `/admin/settings` | ADMIN | List settings merged with defaults. |
| PUT | `/admin/settings/:key` | ADMIN | Create or update a setting (JSON value). |
| DELETE | `/admin/settings/:key` | ADMIN | Reset a setting to its default. |

Catalog, enrollment, content, payment and SpotPlayer management reuse the
module admin controllers built in Phases 2–5:
`/admin/categories`, `/admin/instructors`, `/admin/courses`,
`/admin/reviews`, `/admin/enrollments`, `/admin/files`, `/admin/articles`,
`/admin/content/categories`, `/admin/orders`, `/admin/payments`,
`/admin/spotplayer/*`.

## Staff credential flow

`POST /admin/staff` generates a random password (≈120 bits, base64url), a TOTP
secret and ten recovery codes. The password is hashed with Argon2id, the TOTP
secret is encrypted with `APP_SECRET`, and recovery codes are stored as HMAC
hashes. The plaintext credentials are returned **once** in the response and are
never stored. The UI shows them in a one-time modal with copy buttons.

## System settings

Settings are stored in `system_settings` as JSON key/value rows. Defaults are
merged in when a key is absent:

| Key | Default | Meaning |
| --- | --- | --- |
| `site.title` | `رَدِ راه` | Site title |
| `site.tagline` | `مسیرت رو پیدا کن` | Tagline |
| `site.announcement` | `""` | Top-of-site announcement (empty = off) |
| `support.phone` | `۰۲۱-۹۱۰۸۸۴۵۰` | Support phone |
| `support.email` | `hello@raderah.ir` | Support email |

Keys must match `^[a-zA-Z][a-zA-Z0-9_.-]{1,60}$` and values are capped at
20 KB. Deleting a default key resets it to its default value.

## Data model

`SystemSetting` (`system_settings`) — `key` (PK), `value` (JSONB),
`description`, `updatedById` (`SetNull`), timestamps. Migration:
`apps/api/prisma/migrations/20261229113309_phase6_admin_settings`.

## Frontend

`src/pages/Admin.tsx` is the role-aware shell; each tab is a component under
`src/pages/admin/` and reads/writes through `src/lib/admin.ts` (`adminApi`).
Every tab renders loading, empty and error states from real API responses.
There is no hardcoded demonstration data in the admin panel.
