import { defineConfig, devices } from "@playwright/test";

/**
 * Phase 18 — staging rehearsal: the PRODUCTION build artifacts under the
 * PRODUCTION environment rules.
 *
 * Unlike playwright.config.ts (dev-shaped QA: console OTP, mock gateway),
 * this boots the built API with NODE_ENV=production — the environment
 * validator refuses console OTP, console SMS/e-mail, local storage and
 * sandbox payments here, exactly like the real server. Student logins are
 * therefore impossible in this run; the spec is the deployment smoke a
 * staging box should pass before the go-live checklist:
 *
 *   pnpm test:staging
 */
const API_PORT = 4000;
const WEB_PORT = 8080;
const DATABASE_URL =
  process.env.RADERAH_BROWSER_DATABASE_URL ??
  "postgresql://raderah:raderah@localhost:55432/raderah_browser";

export default defineConfig({
  testDir: ".",
  testMatch: "staging.spec.ts",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    locale: "fa-IR",
    timezoneId: "Asia/Tehran",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // The built API, booted with production-shaped env. Migrations + the
      // seed are idempotent so the same browser DB is reused safely.
      command: [
        "pnpm build >/dev/null 2>&1",
        "pnpm exec prisma migrate deploy",
        "node dist/scripts/seed.js",
        "node dist/main.js",
      ].join(" && "),
      url: `http://localhost:${API_PORT}/api/v1/health/ready`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: {
        NODE_ENV: "production",
        PORT: String(API_PORT),
        DATABASE_URL,
        // Private-network database in this rehearsal, like the compose stack.
        DATABASE_SSL: "disable",
        DATABASE_ALLOW_INSECURE: "true",
        APP_SECRET: "staging-rehearsal-secret-0123456789abcdef0123456789abcdef",
        CORS_ORIGIN: `http://localhost:${WEB_PORT}`,
        PUBLIC_SITE_URL: `http://localhost:${WEB_PORT}`,
        // Go-live shape: payments stay disabled until eNAMAD + credentials.
        PAYMENT_ENABLED: "false",
        PAYMENT_GATEWAY: "none",
        OTP_DELIVERY: "none",
        SMS_PROVIDER: "none",
        EMAIL_PROVIDER: "none",
        NOTIFICATION_WORKER: "false",
        // Production storage is S3; upload paths are not exercised here.
        STORAGE_DRIVER: "s3",
        S3_BUCKET: "raderah-staging-rehearsal",
        S3_ACCESS_KEY_ID: "staging-rehearsal-key",
        S3_SECRET_ACCESS_KEY: "staging-rehearsal-secret",
        RATE_LIMIT_ENABLED: "true",
        LOG_LEVEL: "log",
      },
      cwd: "../apps/api",
    },
    {
      // The built web bundle served the way deploy/nginx.conf serves it.
      command: "pnpm build >/dev/null 2>&1 && node e2e/staging-server.mjs",
      url: `http://localhost:${WEB_PORT}/healthz`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: { PORT: String(WEB_PORT), API_TARGET: `http://localhost:${API_PORT}` },
      cwd: "..",
    },
  ],
});
