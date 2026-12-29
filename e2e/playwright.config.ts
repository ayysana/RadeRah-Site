import { defineConfig, devices } from "@playwright/test";
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "./helpers.js";

/**
 * Phase 17 — full browser QA over the REAL stack.
 *
 * Every run boots the browser database (migrations + Persian seed + the
 * fixed QA admin), starts the built API on :4000 (console OTP delivery,
 * mock payment gateway) and the Vite dev server on :3000 which proxies
 * /api. Journey tests read the one-time codes straight from the API's
 * stdout log — nothing is faked inside the page, the login flow is the
 * production flow.
 *
 *   pnpm test:browser                        # desktop + mobile
 *   pnpm test:browser -- --headed
 *   pnpm test:browser -- --project=desktop
 */
const API_PORT = 4000;
const WEB_PORT = 3000;
const API_LOG = process.env.RADERAH_E2E_API_LOG ?? "/tmp/raderah-browser-e2e-api.log";
const DATABASE_URL =
  process.env.RADERAH_BROWSER_DATABASE_URL ??
  "postgresql://raderah:raderah@localhost:55432/raderah_browser";

// Fresh-enough state on every run, with no destructive command: migrations
// are applied additively (migrate deploy), the idempotent seed refreshes the
// rolling 14-day consultant schedule, and the fixed QA admin is upserted.
// Test users get unique phone numbers per run (see helpers.ts), so leftover
// rows from earlier runs can never collide.
const API_BOOT = [
  "pnpm build >/dev/null 2>&1",
  "pnpm exec prisma migrate deploy",
  "node dist/scripts/seed.js",
  [
    "node dist/scripts/create-admin.js",
    `--email ${ADMIN_EMAIL}`,
    "--role superadmin",
    "--name 'ادمین آزمون مرورگر'",
    `--password ${ADMIN_PASSWORD}`,
  ].join(" "),
  `node dist/main.js 2>&1 | tee ${API_LOG}`,
].join(" && ");

export default defineConfig({
  testDir: ".",
  // staging.spec.ts belongs to the production-shape staging config only.
  testIgnore: "**/staging.spec.ts",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    locale: "fa-IR",
    timezoneId: "Asia/Tehran",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile",
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: [
    {
      command: API_BOOT,
      url: `http://localhost:${API_PORT}/api/v1/health/ready`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: {
        NODE_ENV: "development",
        PORT: String(API_PORT),
        DATABASE_URL,
        APP_SECRET: "browser-e2e-secret-0123456789abcdef0123456789abcdef",
        OTP_DELIVERY: "console",
        PAYMENT_ENABLED: "true",
        PAYMENT_GATEWAY: "mock",
        PAYMENT_CALLBACK_BASE_URL: `http://localhost:${WEB_PORT}`,
        PAYMENT_RESULT_URL: `http://localhost:${WEB_PORT}/#/payment/result`,
        SMS_PROVIDER: "console",
        EMAIL_PROVIDER: "console",
        NOTIFICATION_WORKER: "false",
        DATABASE_SSL: "disable",
        RATE_LIMIT_ENABLED: "false",
        CORS_ORIGIN: `http://localhost:${WEB_PORT}`,
        LOG_LEVEL: "log",
      },
      // Resolved relative to this config file (e2e/), not the repo root.
      cwd: "../apps/api",
    },
    {
      command: "pnpm dev",
      url: `http://localhost:${WEB_PORT}/`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { FORCE_COLOR: "0" },
    },
  ],
});
