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
// Notifications: the console providers record deliveries without a network;
// the background worker is off so suites dispatch explicitly.
process.env.SMS_PROVIDER = 'console';
process.env.EMAIL_PROVIDER = 'console';
process.env.NOTIFICATION_WORKER = 'false';
// The e2e PostgreSQL has no TLS; production defaults to "require".
process.env.DATABASE_SSL = 'disable';
// The coarse per-IP limiter is exercised in rate-limit.e2e-spec.ts with its own low limits.
process.env.RATE_LIMIT_ENABLED = 'false';
