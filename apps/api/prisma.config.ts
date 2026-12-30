import { defineConfig } from 'prisma/config';

// The Prisma 7 CLI does not auto-load .env files. Load apps/api/.env so
// `db:generate` / `db:migrate` work when following the README (DATABASE_URL
// lives there). The file is optional — CI provides the variable through the
// workflow environment instead.
try {
  process.loadEnvFile();
} catch {
  // No .env file present; rely on the ambient environment.
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  // Prisma 7 no longer stores the connection URL inside schema.prisma.
  // The CLI (migrate / introspection) reads it from here, while the API
  // runtime passes a driver adapter to PrismaClient (see src/prisma).
  ...(process.env.DATABASE_URL
    ? { datasource: { url: process.env.DATABASE_URL } }
    : {}),
  migrations: {
    path: 'prisma/migrations',
  },
});
