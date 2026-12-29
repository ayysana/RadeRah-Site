# RadeRah Documentation

Platform documentation, organised by phase. Persian (RTL) is the UI
language; these docs are written in English for the engineering team.

| Document | Contents |
| --- | --- |
| [spotplayer.md](./spotplayer.md) | SpotPlayer DRM licenses and the official web player (Phase 3) |
| [content.md](./content.md) | Educational files, S3 storage and the articles CMS (Phase 4) |
| [payments.md](./payments.md) | Orders, transactions, invoices and Iranian gateways (Phase 5) |
| [admin.md](./admin.md) | Admin dashboard, RBAC, audit logs, settings (Phase 6) |
| [notifications.md](./notifications.md) | SMS/email providers, Persian templates, retries (Phase 7) |
| [security.md](./security.md) | Auth, headers, rate limiting, validation, secrets, logging (Phase 8) |
| [operations.md](./operations.md) | Health/readiness, logging, migrations, scaling, incidents (Phase 8) |
| [backup.md](./backup.md) | Backup & restore runbook (Phase 8) |
| [testing.md](./testing.md) | Test strategy, suites and how to run them (Phase 9) |
| [deployment.md](./deployment.md) | Server, DNS, TLS, storage, launch checklist, rollback (Phase 10) |
| [final-report.md](./final-report.md) | Phase-completion report: commits, endpoints, test results, limitations |

## Architecture at a glance

```
/                     React SPA (Vite, Persian/RTL)          @raderah/web
apps/api              NestJS modular monolith                @raderah/api
  prisma/             schema + migrations (PostgreSQL 18)
src/                  feature UI + typed API clients
deploy/               nginx (container + host TLS) + systemd
scripts/              backup / restore / deploy / rollback
docker-compose.prod.yml   db + api + web production stack
```

Request flow: the browser talks to a single origin (`https://raderah.ir`).
Host nginx terminates TLS and proxies to the web container, whose nginx
serves the SPA and proxies `/api/*` to the API container. Cookies are
HttpOnly/`SameSite=Lax` and never cross origins; CSRF uses the double-submit
pattern. The API talks to PostgreSQL and S3-compatible storage and calls
SpotPlayer / payment / SMS / email providers server-side only.
