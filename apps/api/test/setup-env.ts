// Test environment defaults — applied before the application module loads.
//
// The values are assigned from a dedicated variable (not with ??= and not
// from ambient host variables) so that nothing leaks into boot validation
// from the outside — e.g. a globally exported DATABASE_URL pointing at a
// non-PostgreSQL URL would otherwise crash the suite before the first test.
//
// E2E_DATABASE_URL lets CI point the real-database suites at its own
// PostgreSQL service; locally it defaults to the sandbox instance that
// `pnpm db:up` (or the CI-equivalent) provides.
process.env.NODE_ENV = 'test';
process.env.E2E_DATABASE_URL ??= 'postgresql://raderah:raderah@localhost:55432/raderah_e2e';
process.env.DATABASE_URL = process.env.E2E_DATABASE_URL;
process.env.APP_SECRET = 'test-secret-3f9a2c8e71b64d05a9f6c7e2b1d840a6';
process.env.OTP_DELIVERY = 'none';
process.env.PORT = '4000';
// Payments run against the deterministic mock gateway in tests. The mock is
// rejected by environment validation in production; suites that need the
// disabled path override PAYMENT_GATEWAY_CLIENT with DisabledGateway.
process.env.PAYMENT_ENABLED = 'true';
process.env.PAYMENT_GATEWAY = 'mock';
// Notification providers default to "none" in tests; suites that assert
// delivery override SMS_PROVIDER_CLIENT / EMAIL_PROVIDER_CLIENT with fakes.
// Background auto-retry is disabled so delivery state stays deterministic.
process.env.SMS_PROVIDER = 'none';
process.env.EMAIL_PROVIDER = 'none';
process.env.NOTIFICATION_AUTO_RETRY = 'false';
// The in-process rate limiter is disabled for the functional suites (which
// perform many OTP logins per minute from one IP). Dedicated tests exercise
// the limiter directly with an injected clock.
process.env.RATE_LIMIT_ENABLED = 'false';
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_LOCAL_DIR = '/tmp/raderah-e2e-storage';
