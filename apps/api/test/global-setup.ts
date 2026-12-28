import { execSync } from 'node:child_process';

/**
 * E2E global setup: applies all pending migrations to the e2e database
 * (non-destructive — `prisma migrate deploy` only ever applies migration
 * files). Data isolation is handled by the suites themselves, which wipe
 * their rows in beforeEach, and every test uses unique generated
 * identifiers (phone numbers, e-mails) so leftover rows from previous
 * runs cannot collide either.
 *
 * The default matches test/setup-env.ts — it can be overridden by
 * exporting E2E_DATABASE_URL (CI points it at its PostgreSQL service).
 */
export async function setup(): Promise<void> {
  process.env.E2E_DATABASE_URL ??=
    'postgresql://raderah:raderah@localhost:55432/raderah_e2e';

  execSync('pnpm exec prisma migrate deploy', {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: process.env.E2E_DATABASE_URL },
    stdio: 'pipe',
  });
}
