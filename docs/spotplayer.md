# SpotPlayer Video Integration (Phase 3)

RadeRah uses the official SpotPlayer API and web player to protect course
videos. The integration is **disabled by default** and never fakes playback.

- API docs: <https://spotplayer.ir/help/api>
- Web player docs: <https://spotplayer.ir/help/api/web>

## What is implemented

| Area | Implementation |
|------|----------------|
| Server-side API client | `apps/api/src/spotplayer/spotplayer.client.ts` |
| License lifecycle & entitlement checks | `apps/api/src/spotplayer/spotplayer.service.ts` |
| Endpoints | `apps/api/src/spotplayer/spotplayer.controller.ts` |
| Database model | `SpotPlayerLicense` (`apps/api/prisma/schema.prisma`) |
| Web player embed | `src/components/LessonPlayer.tsx` |
| Student lesson page | `src/pages/Learn.tsx` |

The API key is read from `SPOTPLAYER_API_KEY` on the server and is sent only
in the `$API` header. It is never returned in any HTTP response or embedded
in frontend code.

## How entitlement works

1. A lesson has a SpotPlayer content id in `Lesson.spotplayerLessonKey`.
2. A course has its SpotPlayer course id in `Course.spotplayerCourseId`.
3. `GET /api/v1/courses/:slug/lessons/:lessonId/player` (authenticated)
   checks that the caller has an **active enrollment** (or the lesson is a
   free preview). Without an entitlement it returns `403`.
4. On first authorized access, the server calls
   `POST {SPOTPLAYER_API_BASE}/license/edit/` to create a **student-specific
   license** (watermarked, device-limited, expiring) and stores it encrypted
   at rest (`SpotPlayerLicense.licenseKeyEnc`, AES-256-GCM keyed by
   `APP_SECRET`). The same license is reused on later requests.
5. The response contains the license key, SpotPlayer course/item ids and the
   official web player script/cookie-sync URLs. The frontend loads
   `app-api.js`, creates `new SpotPlayer(el, '/api/v1/spotplayer/cookie')`
   and calls `sp.Open(key, course, item)`.
6. If SpotPlayer is not configured the endpoint returns `503` with a clear
   Persian message. If issuance fails it returns `502` and records a
   `FAILED` license row for administrators.

## License states

`SpotPlayerLicenseStatus`: `ACTIVE`, `EXPIRED`, `REVOKED`, `FAILED`.

- **Expiry** — `SPOTPLAYER_LICENSE_DAYS` sets `expiresAt`. An expired license
  is denied (`403`) and marked `EXPIRED`.
- **Revocation** — administrators revoke a license via
  `POST /api/v1/admin/spotplayer/licenses/:id/revoke`. The server edits the
  SpotPlayer license to remove all device access and clears the content
  limit, then marks it `REVOKED` locally. A revoked license is denied.
- **Recheck** — `POST /api/v1/admin/spotplayer/licenses/:id/recheck` re-checks
  expiry and verifies the SpotPlayer course still exists.

## Device restrictions & watermarking

Licenses are created with:

- `device.p0` = `SPOTPLAYER_DEVICE_LIMIT` (total concurrent devices)
- `device.p6` = `SPOTPLAYER_WEB_DEVICE_LIMIT` (web player)
- `device.p1..p5` = `SPOTPLAYER_APP_DEVICE_LIMIT` (desktop/mobile apps)
- `watermark.texts[0].text` = rendered from `SPOTPLAYER_WATERMARK_TEMPLATE`
  with `{phone}`, `{email}`, `{name}`, `{userId}` placeholders
- `watermark.position` / `reposition` / `margin` from the matching env vars

## Environment variables

| Variable | Default | Notes |
|----------|---------|-------|
| `SPOTPLAYER_ENABLED` | `false` | Master switch |
| `SPOTPLAYER_API_KEY` | — | **Required** when enabled; server-only |
| `SPOTPLAYER_API_BASE` | `https://panel.spotplayer.ir` | API base |
| `SPOTPLAYER_WEB_APP_URL` | `https://app.spotplayer.ir` | Cookie-sync target |
| `SPOTPLAYER_WEB_SCRIPT_URL` | `https://app.spotplayer.ir/assets/js/app-api.js` | Player script |
| `SPOTPLAYER_COOKIE_DOMAIN` | — | e.g. `.raderah.ir` (host-only if unset) |
| `SPOTPLAYER_WATERMARK_TEMPLATE` | `{phone}` | Watermark text template |
| `SPOTPLAYER_DEVICE_LIMIT` | `1` | Total devices (`p0`) |
| `SPOTPLAYER_WEB_DEVICE_LIMIT` | `1` | Web player devices (`p6`) |
| `SPOTPLAYER_APP_DEVICE_LIMIT` | `0` | App devices (`p1..p5`) |
| `SPOTPLAYER_LICENSE_DAYS` | `365` | `0` disables expiry |
| `SPOTPLAYER_TEST_LICENSE` | `false` | Rejected in production |
| `SPOTPLAYER_OFFLINE` | `0` | SpotPlayer `offline` value, passed through unchanged (its unit is not documented) |
| `SPOTPLAYER_WATERMARK_POSITION` | `511` | Bitmask (511 = all positions) |
| `SPOTPLAYER_WATERMARK_REPOSITION` | `15` | Seconds (1–3600) |
| `SPOTPLAYER_WATERMARK_MARGIN` | `40` | Pixels (0–1000) |

Boot-time validation rejects `SPOTPLAYER_ENABLED=true` without an API key,
placeholder keys in production, and test licenses in production.

## Exact steps to activate with real credentials

1. Create a SpotPlayer instructor account at <https://panel.spotplayer.ir>.
2. Upload each course's videos and note the **course id** (`_id`) and each
   video's **content id** (`_id`).
3. Copy the API key from the SpotPlayer dashboard.
4. Set in the API environment:

   ```dotenv
   SPOTPLAYER_ENABLED=true
   SPOTPLAYER_API_KEY=<real key>
   SPOTPLAYER_COOKIE_DOMAIN=.raderah.ir
   SPOTPLAYER_WATERMARK_TEMPLATE={phone}
   ```

5. In the admin panel (or via `PATCH /api/v1/admin/courses/:id`), set the
   course's `spotplayerCourseId` and each lesson's `spotplayerLessonKey`.
6. Verify the course id with `POST /api/v1/admin/spotplayer/courses/:courseId/verify`.
7. Ensure the site is served over HTTPS and the server clock is NTP-synced
   (required by SpotPlayer's cookie-sync flow).

## Documented vs. undocumented endpoints

Only these SpotPlayer endpoints are part of the official documentation
(<https://spotplayer.ir/help/api>) and are used by every critical flow
(issue, reuse, revoke):

- `POST /license/edit/` — create a license
- `POST /license/edit/{id}` — edit a license (`name`, `data.limit`, `device`)

`GET /course/edit/{id}`, `GET /course/?p=0` and `GET /license/?p=0` are
**not documented** by SpotPlayer. They back only the optional administrator
conveniences *verify course id* and *recheck license*; a failure there is
reported as an error message and never blocks issuing or revoking a license.
Treat those two actions as best-effort until confirmed against a real account.

## Revocation semantics

Revoking a license (administrator, refund, or enrollment revocation) sends
`device: { p1..p6: 0 }` plus an empty content limit. `p0` (the "all devices"
total) is intentionally omitted because its documented range is 1–99, while
`p1`–`p6` accept 0. Local access ends immediately even if SpotPlayer is
unreachable; the row then carries `remote_revoke_pending` in `errorMessage`
so an administrator can retry it.

## Expiry

SpotPlayer's documented API has no license-expiry field. Expiry is enforced
by RadeRah: the player endpoint refuses to return the key once `expiresAt`
has passed and a maintenance job revokes expired licenses at SpotPlayer so
native apps stop playing too. Until that job runs, a key that was already
handed to a student remains usable in SpotPlayer's native apps — this is an
inherent limitation of the provider's API.

## Cookie sync endpoint

`GET /api/v1/spotplayer/cookie` mirrors the official `/spotx` flow: it
forwards the browser's `X` cookie to `SPOTPLAYER_WEB_APP_URL` and returns the
refreshed value as a cookie scoped to `SPOTPLAYER_COOKIE_DOMAIN`. It is
public because the official player calls it directly; it relays an opaque
player token and stores nothing server-side.

## Tests

- `apps/api/src/spotplayer/spotplayer.client.spec.ts` — header/body contract,
  error mapping, cookie freshness.
- `apps/api/test/spotplayer.e2e-spec.ts` — entitlement enforcement, license
  issue/reuse, free preview, admin listing/revocation, expiry, issuance
  failure, disabled (503) mode and cookie sync, using a fake SpotPlayer client.

## Remaining external dependency

Real video playback requires a SpotPlayer account, API key, uploaded videos
and (per SpotPlayer) account credit. Without these the integration is fully
implemented and tested but the player endpoint returns `503`.
