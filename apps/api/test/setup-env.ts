// Test environment defaults — applied before the application module loads.
// The e2e suite overrides PrismaService, so the database is never contacted;
// DATABASE_URL is only validated for shape at boot time.
//
// The values are assigned unconditionally (not with ??=) so that ambient
// variables from the host environment cannot leak into the boot validation —
// e.g. a globally exported DATABASE_URL pointing at a non-PostgreSQL URL
// would otherwise crash the suite before the first test runs.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  'postgresql://placeholder:placeholder@localhost:5432/placeholder';
process.env.PORT = '4000';
