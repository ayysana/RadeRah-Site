# Deployment & Launch (Phase 10)

How to deploy RadeRah to a production server for the Iranian audience.
Everything here is designed around services reachable from inside Iran.

The deployment is a single-host Docker Compose stack:

```
browser ──HTTPS──▶ host nginx (TLS, edge rate limit) ──▶ web container (nginx, :8080)
                                                             ├── /            → SPA
                                                             └── /api/*       → api container (:4000)
                                                                                    └── db (postgres, internal)
                                                                                    └── S3-compatible storage
```

## 1. Server prerequisites

- A Linux server (Ubuntu 22.04/24.04 recommended) inside Iran with a public
  IP, ≥ 2 vCPU / 4 GB RAM / 40 GB SSD to start.
- Docker Engine + Compose plugin:
  ```bash
  curl -fsSL https://get.docker.com | sh
  sudo usermod -aG docker "$USER"   # re-login afterwards
  ```
- nginx + certbot on the host:
  ```bash
  sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx
  ```
- Git access to the repository (`git@github.com:ayysana/RadeRah-Site.git`).

Clone to the standard path used by the scripts:

```bash
sudo mkdir -p /opt/raderah && sudo chown "$USER" /opt/raderah
git clone git@github.com:ayysana/RadeRah-Site.git /opt/raderah
cd /opt/raderah
git checkout work/raderah-complete-platform   # or the merged main once approved
```

## 2. DNS

Create `A`/`AAAA` records pointing to the server IP:

| Name | Type | Value |
| --- | --- | --- |
| `raderah.ir` | A | server IP |
| `www.raderah.ir` | A | server IP (or CNAME → `raderah.ir`) |

Wait for propagation (`dig +short raderah.ir`) before issuing certificates.

## 3. Environment files

```bash
cp .env.production.example .env.production
cp apps/api/.env.production.example apps/api/.env.production
chmod 600 .env.production apps/api/.env.production
```

Fill in **every** value. Security-relevant ones:

- `POSTGRES_PASSWORD` (root `.env.production`) — a long random string.
- `DATABASE_URL` (API) — must use the same password, host `db`.
- `APP_SECRET` — `openssl rand -hex 32`.
- `TRUST_PROXY=1`, `CORS_ORIGIN=https://raderah.ir,https://www.raderah.ir`.
- `OTP_DELIVERY=sms` + `SMS_PROVIDER=kavenegar` + `KAVENEGAR_API_KEY/SENDER`.
- `EMAIL_PROVIDER=smtp` + `SMTP_*` + `EMAIL_FROM`.
- `STORAGE_DRIVER=s3` + `S3_*` (required in production).

Production validation refuses to boot with placeholder secrets
(`change-me-*`), console providers, `CORS_ORIGIN=*`, local storage or a
short `APP_SECRET`. See [docs/security.md](./security.md).

## 4. Start the stack

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

This builds both images, starts PostgreSQL, and brings up the API and web
containers. The web container listens on `127.0.0.1:8080` only.

## 5. Initialize the database

```bash
# apply all migrations (idempotent)
docker compose -f docker-compose.prod.yml --env-file .env.production \
  run --rm --no-deps api ./node_modules/.bin/prisma migrate deploy

# seed default categories and notification templates (idempotent)
docker compose -f docker-compose.prod.yml --env-file .env.production \
  run --rm --no-deps api node dist/scripts/seed.js

# create the first superadmin (prints credentials ONCE)
docker compose -f docker-compose.prod.yml --env-file .env.production \
  run --rm api node dist/scripts/create-admin.js \
  --email ops@raderah.ir --role superadmin --name "مدیر رَدِ راه"
```

Store the printed password, TOTP secret and recovery codes in a password
manager immediately.

## 6. HTTPS & reverse proxy

Install the host nginx site and issue a certificate:

```bash
sudo cp deploy/nginx-host.conf /etc/nginx/sites-available/raderah
sudo ln -sf /etc/nginx/sites-available/raderah /etc/nginx/sites-enabled/raderah
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t

# temporary HTTP-only server for the ACME challenge, then:
sudo certbot --nginx -d raderah.ir -d www.raderah.ir \
  --redirect --agree-tos -m ops@raderah.ir --no-eff-email

sudo nginx -t && sudo systemctl reload nginx
```

`deploy/nginx-host.conf` terminates TLS (1.2/1.3), redirects HTTP→HTTPS,
sets HSTS and applies edge rate limits in front of the API limiter.

Auto-renewal is installed by certbot (`systemctl list-timers | grep certbot`).

## 7. Object storage

Use an S3-compatible bucket reachable from Iran (ArvanCloud is the default
example). In the API env:

```env
STORAGE_DRIVER=s3
S3_ENDPOINT=https://s3.ir-thr-at1.arvanstorage.ir
S3_REGION=us-east-1
S3_BUCKET=raderah-content
S3_ACCESS_KEY_ID=…
S3_SECRET_ACCESS_KEY=…
S3_FORCE_PATH_STYLE=true
```

Keep the bucket private; the API serves files through short-lived signed
links. Enable bucket versioning for recovery.

## 8. SpotPlayer

```env
SPOTPLAYER_ENABLED=true
SPOTPLAYER_API_KEY=<server-side API key from the SpotPlayer panel>
SPOTPLAYER_COOKIE_DOMAIN=.raderah.ir
```

The API issues a student-specific license (see
[docs/spotplayer.md](./spotplayer.md)) and the web app embeds the official
player. While disabled, the lesson player answers 503 with a clear message —
no fake playback. Verify a course's SpotPlayer mapping from the admin panel
(**مجوزهای ویدیو** → verify course).

## 9. Payments (after eNAMAD approval)

The gateway ships **disabled** and must stay off until the eNAMAD approval
and gateway credentials are available:

```env
PAYMENT_ENABLED=true
PAYMENT_GATEWAY=zarinpal            # or idpay
ZARINPAL_MERCHANT_ID=<36-char UUID> # or IDPAY_API_KEY=…
PAYMENT_CALLBACK_BASE_URL=https://raderah.ir
PAYMENT_RESULT_URL=https://raderah.ir/#/payment/result
PAYMENT_SANDBOX=false
```

No code change is required to activate it. First test with the gateway's
sandbox, then switch `PAYMENT_SANDBOX=false`. See
[docs/payments.md](./payments.md).

## 10. Backups

Schedule daily backups (see [docs/backup.md](./backup.md)):

```cron
30 2 * * * cd /opt/raderah && BACKUP_DIR=/var/backups/raderah RETENTION_DAYS=30 BACKUP_S3_BUCKET=s3://raderah-backups ./scripts/backup-db.sh >> /var/log/raderah-backup.log 2>&1
```

## 11. Run as a service

```bash
sudo cp deploy/systemd/raderah.service /etc/systemd/system/raderah.service
sudo systemctl daemon-reload
sudo systemctl enable --now raderah
```

The unit keeps the Compose stack up and restarts it on boot.

## 12. Deploying updates and rolling back

```bash
./scripts/deploy.sh work/raderah-complete-platform   # fetch, build, migrate, up, healthcheck
./scripts/rollback.sh <previous-ref>                 # rebuild + restart an earlier release
```

Database rollback requires restoring a pre-deploy dump
(`./scripts/restore-db.sh <dump> --yes`) — see docs/backup.md.

## 13. Final production checklist

- [ ] `raderah.ir` and `www.raderah.ir` resolve to the server.
- [ ] HTTPS works and HTTP redirects to HTTPS (`curl -I http://raderah.ir`).
- [ ] `curl https://raderah.ir/api/v1/health/ready` returns `200` with
      `checks.database=up` and `checks.storage=up`.
- [ ] Migration `prisma migrate deploy` applied; `_prisma_migrations` has no
      failed rows.
- [ ] First superadmin created; MFA confirmed; recovery codes stored.
- [ ] `apps/api/.env.production` has no `change-me-*` values (`chmod 600`).
- [ ] OTP delivery (`OTP_DELIVERY=sms`) verified with a real number.
- [ ] Email notifications verified (receipts / staff welcome).
- [ ] S3 bucket private; signed file download works; article image renders.
- [ ] SpotPlayer lesson plays for an enrolled student and is blocked for
      others.
- [ ] Payment gateway left OFF until eNAMAD + credentials; when enabled,
      a sandbox purchase and a real callback both verified.
- [ ] Daily backup cron installed and a restore drill completed.
- [ ] `docker compose ps` shows `db`, `api`, `web` healthy; systemd unit
      enabled.
- [ ] `pnpm audit` clean; CI green on the deployed commit.

## External dependencies (not supplied)

The following require accounts/credentials/approvals that are outside the
repository and must be provided by the RadeRah team:

| Dependency | Needed for | Status without it |
| --- | --- | --- |
| Domain + DNS + server | hosting | not reachable |
| TLS certificate (Let's Encrypt) | HTTPS | HTTP only |
| ArvanCloud/S3 bucket + keys | file/article storage | production boot blocked |
| SpotPlayer account + API key | protected video | player answers 503 |
| eNAMAD approval + gateway merchant | online payments | checkout answers 503 |
| Kavenegar (or other SMS) key | OTP + SMS notifications | OTP login unavailable |
| SMTP credentials | email notifications | email notifications skipped |
