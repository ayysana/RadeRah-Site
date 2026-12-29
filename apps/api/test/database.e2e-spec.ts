import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

/**
 * Database & migration integrity checks.
 *
 * The e2e global setup applies every Prisma migration to the test database
 * (`prisma migrate deploy`). These tests assert that the resulting schema
 * matches what the application relies on: all migrations applied cleanly,
 * every table exists, and the unique/foreign-key constraints that protect
 * data integrity are present.
 */
describe('Database schema & migrations (e2e)', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: process.env.E2E_DATABASE_URL!,
      }),
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('has applied every migration without failures or rollbacks', async () => {
    const rows = await prisma.$queryRaw<
      Array<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }>
    >`SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations`;

    expect(rows.length).toBeGreaterThanOrEqual(9);
    for (const row of rows) {
      expect(row.finished_at, `migration ${row.migration_name} not finished`).not.toBeNull();
      expect(row.rolled_back_at, `migration ${row.migration_name} rolled back`).toBeNull();
    }
  });

  it('contains every table the platform depends on', async () => {
    const rows = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public'
    `;
    const tables = new Set(rows.map((r) => r.table_name));

    const expected = [
      'users',
      'sessions',
      'otp_requests',
      'recovery_codes',
      'categories',
      'instructors',
      'courses',
      'course_sections',
      'lessons',
      'enrollments',
      'lesson_progress',
      'reviews',
      'spotplayer_licenses',
      'content_categories',
      'educational_files',
      'articles',
      'orders',
      'order_items',
      'payments',
      'refunds',
      'invoices',
      'system_settings',
      'notification_templates',
      'notifications',
      'audit_logs',
    ];
    for (const table of expected) {
      expect(tables.has(table), `missing table: ${table}`).toBe(true);
    }
  });

  it('enforces the unique constraints that prevent duplicate data', async () => {
    const rows = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname FROM pg_indexes WHERE schemaname = 'public'
    `;
    const indexes = new Set(rows.map((r) => r.indexname));

    const expected = [
      'users_email_key',
      'users_phone_key',
      'sessions_tokenHash_key',
      'categories_slug_key',
      'courses_slug_key',
      'enrollments_userId_courseId_key',
      'lesson_progress_userId_lessonId_key',
      'reviews_courseId_userId_key',
      'spotplayer_licenses_userId_courseId_key',
      'spotplayer_licenses_spotplayerLicenseId_key',
      'articles_slug_key',
      'content_categories_kind_slug_key',
      'orders_orderNumber_key',
      'orders_idempotencyKey_key',
      'payments_authority_key',
      'payments_idempotencyKey_key',
      'invoices_orderId_key',
      'invoices_invoiceNumber_key',
      'notification_templates_key_key',
    ];
    for (const index of expected) {
      expect(indexes.has(index), `missing unique index: ${index}`).toBe(true);
    }
  });

  it('enforces foreign keys for the core relations', async () => {
    const rows = await prisma.$queryRaw<
      Array<{ table_name: string; column_name: string; foreign_table: string }>
    >`
      SELECT tc.table_name, kcu.column_name, ccu.table_name AS foreign_table
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
      JOIN information_schema.constraint_column_usage ccu
        ON ccu.constraint_name = tc.constraint_name
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_name IN ('enrollments', 'lessons', 'order_items', 'payments', 'spotplayer_licenses')
    `;
    const keys = new Set(rows.map((r) => `${r.table_name}.${r.column_name}->${r.foreign_table}`));

    expect(keys.has('enrollments.userId->users')).toBe(true);
    expect(keys.has('enrollments.courseId->courses')).toBe(true);
    expect(keys.has('lessons.sectionId->course_sections')).toBe(true);
    expect(keys.has('lessons.courseId->courses')).toBe(true);
    expect(keys.has('order_items.orderId->orders')).toBe(true);
    expect(keys.has('order_items.courseId->courses')).toBe(true);
    expect(keys.has('payments.orderId->orders')).toBe(true);
    expect(keys.has('spotplayer_licenses.userId->users')).toBe(true);
    expect(keys.has('spotplayer_licenses.courseId->courses')).toBe(true);
  });

  it('rejects a duplicate unique value without leaving partial writes', async () => {
    const slug = `db-test-${Date.now()}`;
    const created = await prisma.category.create({
      data: { name: 'دستهٔ آزمایشی', slug },
    });
    await expect(
      prisma.category.create({ data: { name: 'تکراری', slug } }),
    ).rejects.toMatchObject({ code: 'P2002' });
    expect(await prisma.category.count({ where: { slug } })).toBe(1);
    await prisma.category.delete({ where: { id: created.id } });
  });
});
