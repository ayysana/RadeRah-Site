# Database Backup & Recovery Runbook

RadeRah stores all persistent platform data (users, courses, enrollments,
orders, payments, licenses, articles, notifications, audit logs) in
PostgreSQL. Uploaded files live in S3-compatible object storage and should
be backed up via bucket versioning or a separate object-storage policy.

## Backup

`scripts/backup-db.sh` writes a compressed custom-format dump
(`pg_dump -Fc`) to `./backups/raderah-<UTC timestamp>.dump`.

```bash
# manual backup
./scripts/backup-db.sh

# custom location + longer retention
BACKUP_DIR=/var/backups/raderah RETENTION_DAYS=30 ./scripts/backup-db.sh

# also upload to S3 (requires aws CLI + credentials)
BACKUP_S3_BUCKET=s3://raderah-backups ./scripts/backup-db.sh
```

The script uses the running `db` service from `docker-compose.prod.yml`
(`docker compose exec`), falling back to a local `pg_dump` against
`DATABASE_URL` when the stack is not containerised. It refuses to keep an
empty dump and prunes local dumps older than `RETENTION_DAYS` (default 14).

### Schedule (cron)

```cron
# Daily at 02:30 Tehran time, keep 30 days, upload off-host
30 2 * * * cd /opt/raderah && BACKUP_DIR=/var/backups/raderah RETENTION_DAYS=30 BACKUP_S3_BUCKET=s3://raderah-backups ./scripts/backup-db.sh >> /var/log/raderah-backup.log 2>&1
```

Verify the cron job by checking `/var/log/raderah-backup.log` and that new
files appear in the backup directory.

## Restore

Restoring **replaces** the target database. Stop the API first so no writes
occur during the restore.

```bash
cd /opt/raderah
docker compose -f docker-compose.prod.yml stop api
./scripts/restore-db.sh /var/backups/raderah/raderah-20261229T023000Z.dump --yes
docker compose -f docker-compose.prod.yml start api
curl -fsS http://127.0.0.1:8080/api/v1/health/ready
```

The restore uses `pg_restore --clean --if-exists --no-owner`, so it drops
and recreates objects from the dump. If the schema has advanced since the
dump, run `prisma migrate deploy` afterwards to apply newer migrations.

### Restore drill (recommended monthly)

1. Create a scratch database: `createdb -h db -U raderah raderah_restore_test`.
2. Restore into it with `pg_restore --no-owner -d raderah_restore_test <dump>`.
3. Point a staging API at it and check `/api/v1/health/ready` plus a login.
4. Drop the scratch database.

## Recovery objectives

- **RPO** (data loss window): 24 hours with daily backups; lower by
  increasing cron frequency (e.g. hourly) and enabling WAL archiving.
- **RTO** (time to restore): minutes for a small/medium database — the dump
  is compressed custom format and restores in a single `pg_restore` pass.

## Object storage

Educational files and article images are stored in S3-compatible storage
(ArvanCloud/AWS/MinIO). Enable bucket versioning and lifecycle rules on the
provider side; a database restore does not restore deleted objects.
