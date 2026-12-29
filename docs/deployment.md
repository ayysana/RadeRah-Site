# Deployment & launch guide (Phase 10)

This guide takes the `work/raderah-complete-platform` branch from a git
checkout to a running production site for an Iranian audience. Every step is
written to be executed by someone with access to the server — nothing here
assumes credentials that have not been supplied.

> **Nothing in this repository has been deployed.** No domain, hosting account,
> payment credential or provider key was available during development; the
> Docker images and nginx configuration were syntax-checked but not built on a
> Docker host. Run the smoke checks in §7 after the first `docker compose build`.

## 1. Architecture

```
                    Internet
                       │  443 (TLS) / 80
              ┌────────▼─────────┐
              │  reverse proxy    │  nginx on the host (TLS termination,
              │  (host nginx or   │  optional; the container also serves
              │   Caddy)          │  plain HTTP on WEB_PORT)
              └────────┬─────────┘
                       │ 127.0.0.1:8080
        ┌──────────────▼──────────────┐
        │ web  (nginx:1.27-alpine)    │  static React build + /api/ proxy
        └──────────────┬──────────────┘
                       │ internal network only
        ┌──────────────▼──────────────┐      ┌──────────────────────┐
        │ api  (Node 24, NestJS)      │─────▶│ db (PostgreSQL 18)   │
        │ migrations run on start     │      │ private volume       │
        └──────────────┬──────────────┘      └──────────┬───────────┘
                       │ outbound only                  │ pg_dump daily
          ┌────────────┼──────────────┐        ┌────────▼───────────┐
          ▼            ▼              ▼        │ backup sidecar     │
        SMS gateway   SMTP / e-mail   S3 storage └────────────────────┘
                       (SpotPlayer, payment gateway — optional)
```

`docker-compose.prod.yml` defines the four services. Only the `web` container
publishes a port (`${WEB_BIND:-127.0.0.1}:${WEB_PORT:-8080}`); the database
and the API live on an internal network and are never reachable from the
Internet. The in-process rate limiter and notification worker are designed for
this **single API instance** — see §11 before scaling out.

## 2. Prerequisites

| Requirement | Notes |
|-------------|-------|
| Linux server, 2 vCPU / 4 GB RAM minimum | 20 GB disk + room for backups |
| Docker Engine ≥ 24 and the Compose v2 plugin | `docker compose version` must work |
| A domain pointing at the server (A/AAAA records) | e.g. `raderah.ir` and `www.raderah.ir` |
| A TLS certificate | Let's Encrypt (`certbot`) is usually reachable from Iranian servers; otherwise use a certificate from an Iranian CA or a CDN in front |
| PostgreSQL 18 image | pulled automatically |
| Outbound HTTPS to: SMS provider, SMTP server, object storage, SpotPlayer | check each from the server with `curl -I` before going live |
| Iran hosting considerations | If the audience is inside Iran, host in an Iranian data center or a CDN with Iranian PoPs for latency; content is Persian/RTL and fonts are self-hosted (no Google Fonts dependency) |

## 3. Configuration files

Two files, both git-ignored, both with a committed example:

| File | Used by | Example |
|------|---------|---------|
| `.env.production` | `docker compose` (database credentials, ports, backup schedule) | `.env.production.example` |
| `apps/api/.env.production` | the API container (`env_file`) | `apps/api/.env.production.example` |

```bash
cp .env.production.example .env.production
cp apps/api/.env.production.example apps/api/.env.production
chmod 600 .env.production apps/api/.env.production
```

Generate secrets — never reuse the example values (the API refuses to boot
with them in production):

```bash
openssl rand -hex 32     # APP_SECRET
openssl rand -hex 24     # POSTGRES_PASSWORD
openssl rand -hex 16     # any provider secret you generate yourself
```

### Minimum required before the first start

| Variable | Value |
|----------|-------|
| `POSTGRES_USER` / `POSTGRES_DB` / `POSTGRES_PASSWORD` | database credentials (compose) |
| `APP_SECRET` | 64-hex secret — used for session hashing, OTP hashing and encrypting SpotPlayer keys. **Back it up: losing it invalidates every session and every stored license key.** |
| `CORS_ORIGIN` | `https://raderah.ir, https://www.raderah.ir` — exact origins, never `*` |
| `STORAGE_DRIVER` + `S3_*` | `s3` with a **private** bucket (local storage is rejected in production) |
| `OTP_DELIVERY` | `sms` (the only production value) → requires an SMS provider below |
| `TRUST_PROXY=true`, `TRUST_PROXY_HOPS=1` | set by compose; keep `1` with one proxy hop |

Everything else has safe defaults; the API validates the whole environment at
boot and refuses to start with a clear message if something is inconsistent.

## 4. External services

### 4.1 SMS (required for student login)

```ini
SMS_PROVIDER=kavenegar          # or "http" for any Kavenegar-compatible endpoint
KAVENEGAR_API_KEY=...
OTP_DELIVERY=sms
```

`SMS_PROVIDER=none`/`console` is rejected in production. Test delivery from
the admin panel (**اعلان‌ها و پیامک ← ارسال آزمایشی**, SUPERADMIN only) after the
first start.

### 4.2 E-mail (recommended)

```ini
EMAIL_PROVIDER=smtp
SMTP_HOST=mail.raderah.ir
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=no-reply@raderah.ir
SMTP_PASS=...
EMAIL_FROM="رَدِ راه <no-reply@raderah.ir>"
```

Set `site.supportEmail` in the admin settings — every contact-form message,
seminar request and counselling booking is e-mailed there.

### 4.3 Object storage (required)

Any S3-compatible service (ArvanCloud, Digistan, …):

```ini
STORAGE_DRIVER=s3
S3_ENDPOINT=https://s3.ir-thr-at1.arvanstorage.ir
S3_BUCKET=raderah-content
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_REGION=ir-thr-at1
S3_FORCE_PATH_STYLE=true       # most Iranian providers need this
S3_PUBLIC_BASE_URL=             # leave empty: files are served through signed links only
```

The bucket must be **private**; downloads go through short-lived signed URLs
issued by the API after the access policy is checked (`STORAGE_DOWNLOAD_TTL_SECONDS`, default 120).

### 4.4 SpotPlayer (video)

```ini
SPOTPLAYER_ENABLED=true
SPOTPLAYER_API_KEY=...          # from your SpotPlayer panel
SPOTPLAYER_COOKIE_DOMAIN=raderah.ir
SPOTPLAYER_DEVICE_LIMIT=1
SPOTPLAYER_WEB_DEVICE_LIMIT=1
SPOTPLAYER_LICENSE_DAYS=365
```

Create the courses in SpotPlayer first, then enter each course's SpotPlayer
course id and each lesson's item key in the admin course editor. Without a
key the player endpoint answers **503** with a clear message — it never
pretends to play video. See `docs/spotplayer.md`.

### 4.5 Payments (disabled by default — keep it so until eNAMAD approval)

```ini
PAYMENT_ENABLED=false           # leave as-is for launch
```

To enable later, **without any code change**: obtain the eNAMAD trust seal
(نماد اعتماد الکترونیکی) for the domain, then set `PAYMENT_ENABLED=true`,
`PAYMENT_GATEWAY=zarinpal` (or `idpay`), the merchant credential, and
`PAYMENT_CALLBACK_BASE_URL=https://raderah.ir`. Sandbox mode is for staging
only; the mock gateway is rejected in production. Orders created while the
gateway was off stay payable afterwards.

## 5. First deployment

```bash
# on the server, as a non-root user with Docker access
git clone https://github.com/ayysana/RadeRah-Site.git raderah
cd raderah
git checkout work/raderah-complete-platform
# …create the two env files as in §3 …

docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml ps          # all "healthy"
docker compose -f docker-compose.prod.yml logs -f api  # wait for "migrations applied" and the Nest banner
```

The API entrypoint runs `prisma migrate deploy` **before** starting the
server, so a fresh database and an upgrade both apply automatically.

Then:

```bash
# 1) first administrator — prints password, TOTP secret and recovery codes ONCE
docker compose -f docker-compose.prod.yml exec api \
  node dist/scripts/create-admin.js --email ops@raderah.ir --role superadmin --name "Ops"

# 2) smoke checks (§7)

# 3) optional: import existing articles (docs/content.md)
docker compose -f docker-compose.prod.yml exec api \
  node dist/scripts/import-articles.js --dir ./content/articles --category "راهنمای مطالعه" --dry-run
```

Sign in at `https://raderah.ir/login` → **کارکنان**, change the system settings
(support phone/e-mail/hours/address, enrollment defaults) under
**تنظیمات سیستم**, create the staff accounts (each gets their own password +
TOTP), and create categories, courses and content.

## 6. Reverse proxy and TLS

The `web` container listens on plain HTTP at `127.0.0.1:8080`. Terminate TLS
in front of it. Two options:

**A. Host nginx + certbot (example)**

```nginx
server {
    listen 443 ssl http2;
    server_name raderah.ir www.raderah.ir;
    ssl_certificate     /etc/letsencrypt/live/raderah.ir/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/raderah.ir/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    client_max_body_size 60m;          # uploads (STORAGE_MAX_FILE_MB + overhead)
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
server { listen 80; server_name raderah.ir www.raderah.ir; return 301 https://$host$request_uri; }
```

The commented TLS block in `deploy/nginx.conf` shows the same headers for the
case where the container terminates TLS itself.

**B. Caddy** — `raderah.ir { reverse_proxy 127.0.0.1:8080 }` handles certificates automatically.

With either option the client IP arrives through one proxy hop — exactly what
`TRUST_PROXY_HOPS=1` expects. If you add a CDN or a second proxy, increase it
and make sure the outermost layer forwards the real client IP.

Firewall: expose only 80/443 (and SSH). Never publish 4000 or 5432.

## 7. Smoke checks after every deployment

```bash
curl -fsS https://raderah.ir/healthz                          # web container
curl -fsS https://raderah.ir/api/v1/health                    # liveness
curl -fsS https://raderah.ir/api/v1/health/ready              # database reachable
curl -fsS https://raderah.ir/api/v1/settings/public           # public settings
curl -s  -o /dev/null -w "%{http_code}\n" https://raderah.ir/api/v1/admin/stats   # 401 expected
```

Then in a browser: student login with a real SMS code, open the catalog, staff
login with TOTP, send the admin SMS test, download a file as an enrolled
student, submit the contact form and find it under **پیام‌ها و درخواست‌ها**.

## 8. Backups and restore

- The `backup` sidecar takes a compressed `pg_dump` every day at
  `BACKUP_HOUR` (default 03:00), keeps `BACKUP_KEEP_DAYS` (14), verifies each
  archive with `pg_restore --list` and writes a SHA-256 next to it in the
  `raderah_backups` volume.
- **Copy the backups off the server** (object storage, another host). A backup
  that lives on the same disk as the database is not a backup.
- From the host: `scripts/backup.sh` and `scripts/restore.sh <dump>` (the
  restore asks for confirmation and saves a safety copy of the current dump
  first).
- **Also back up `APP_SECRET`** and the two env files in your password manager.
  The database alone is not enough: license keys and OTP/session hashes depend
  on it.

Restore drill (do this once before launch and then yearly):

```bash
docker compose -f docker-compose.prod.yml stop api web
docker compose -f docker-compose.prod.yml run --rm backup sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists /backups/<file>.dump'
docker compose -f docker-compose.prod.yml up -d
```

## 9. Upgrades and rollbacks

```bash
git fetch origin && git checkout work/raderah-complete-platform && git pull --ff-only
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml up -d      # migrations apply on start
# smoke checks (§7)
```

Always take a backup right before an upgrade that includes a migration:

```bash
docker compose -f docker-compose.prod.yml exec backup sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > pre-upgrade.dump
```

Rollback: `git checkout <previous commit>` → `build` → `up -d`, then restore
`pre-upgrade.dump` if the new version had migrated the database (there are no
down-migrations; a restore is the supported way back).

Tag releases on the branch (`git tag raderah-YYYY.MM.NN`) so the running
version is unambiguous.

## 10. Operations

| Task | How |
|------|-----|
| Logs | `docker compose logs -f api` — JSON lines with request ids; secrets, OTPs, tokens and cookies are redacted |
| Maintenance mode | Admin **تنظیمات سیستم ← platform.maintenanceMode** (SUPERADMIN): public API answers 503; `/admin/*`, `/auth/*`, health and gateway callbacks stay available |
| Notification queue | The worker retries failed sends after 1 / 5 / 15 minutes; **اعلان‌ها و پیامک** shows every attempt and allows a manual resend |
| Sessions | Staff can revoke a user's sessions from the admin panel; password/TOTP rotation revokes them automatically |
| Rate limits | App: `RATE_LIMIT_*` per IP and route class (429 + `Retry-After`); nginx `limit_req` is an independent second layer |
| Health | `/api/v1/health/ready` returns 503 when the database is unreachable — use it for the load balancer probe |

## 11. Scaling notes (only when needed)

- **More API replicas**: move rate limiting to nginx only (already configured)
  or a shared store, and run `NOTIFICATION_WORKER=true` on exactly one
  replica (`NOTIFICATION_WORKER=false` on the others).
- **Database**: the compose file is for a single host. For managed PostgreSQL
  set `DATABASE_URL` to it, `DATABASE_SSL=verify-full` and
  `DATABASE_SSL_CA_FILE=/path/to/ca.pem`.
- **Static assets**: hashed and cached immutably; a CDN in front of the web
  container is safe. Do **not** cache `/api/` except `/api/v1/settings/public`.

## 12. Go-live checklist

- [ ] DNS records point to the server; TLS certificate valid for both hostnames; HSTS enabled.
- [ ] Both env files filled with generated secrets, mode `600`, stored in the password manager together with `APP_SECRET`.
- [ ] `docker compose ps` shows four healthy services; §7 smoke checks pass.
- [ ] First super-administrator created; password, TOTP secret and recovery codes stored; `adminLogin` tested from a second device.
- [ ] SMS provider verified with a real phone (admin **ارسال آزمایشی**); e-mail verified by submitting the contact form and receiving it at `site.supportEmail`.
- [ ] Object storage bucket private; a test upload downloads correctly through a signed link.
- [ ] All Phase 1 seminar entries reviewed/replaced with the real schedule (they are static content in `src/lib/data.ts`); counseling prices and names in the same file reviewed.
- [ ] Existing articles imported (`import-articles.js`) and proof-read in the admin editor.
- [ ] Payments **still disabled** (`PAYMENT_ENABLED=false`); the site explains that online payment is coming soon. Enable only after eNAMAD + gateway credentials exist.
- [ ] Legal pages present and linked from the footer: privacy policy, terms, refund policy, eNAMAD seal (once issued).
- [ ] Backups verified by a restore drill (§8) and copied off-server.
- [ ] Server firewall: only 80/443/SSH; SSH key-based only.
- [ ] `pnpm audit` clean; CI green on the exact commit that was deployed.

## 13. Known limitations

- Docker images, compose and nginx were **not executed during development**
  (no Docker daemon); treat the first `docker compose build` as a real test
  and report anything that differs from this guide.
- The Content-Security-Policy exception for the SpotPlayer player
  (`app.spotplayer.ir`) is based on the official documentation and unverified
  against the live player (no credentials).
- Local development used PostgreSQL 19 (embedded binaries); CI and production
  use PostgreSQL 18. The migrations use only features available in both.
- The end-to-end suites drive the HTTP API, not a real browser; the React
  pages are covered by component tests in jsdom.
- Seminars, counsellors and their fees are static marketing content from
  Phase 1; requests related to them are tracked in the database, but the
  schedule itself is edited in code until a seminar module is added.
