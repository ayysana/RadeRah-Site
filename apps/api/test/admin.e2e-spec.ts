import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OTP_SENDER } from '../src/auth/otp-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { totpCode } from '../src/common/crypto.js';
import {
  createStaffAndLogin,
  loginStudent,
  ORIGIN,
  OtpCaptor,
  sessionFromResponse,
  type AuthSession,
} from './helpers.js';

async function wipe(prisma: PrismaService) {
  await prisma.supportRequest.deleteMany({});
  await prisma.notificationLog.deleteMany({});
  await prisma.systemSetting.deleteMany({});
  await prisma.otpRequest.deleteMany({});
  await prisma.refund.deleteMany({});
  await prisma.invoice.deleteMany({});
  await prisma.payment.deleteMany({});
  await prisma.orderItem.deleteMany({});
  await prisma.order.deleteMany({});
  await prisma.spotPlayerLicense.deleteMany({});
  await prisma.lessonProgress.deleteMany({});
  await prisma.review.deleteMany({});
  await prisma.enrollment.deleteMany({});
  await prisma.educationalFile.deleteMany({});
  await prisma.article.deleteMany({});
  await prisma.contentCategory.deleteMany({});
  await prisma.lesson.deleteMany({});
  await prisma.courseSection.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.session.deleteMany({});
  await prisma.user.deleteMany({});
  await prisma.category.deleteMany({});
  await prisma.course.deleteMany({});
  await prisma.instructor.deleteMany({});
}

type StaffSession = AuthSession & { email: string };

function auth(session: AuthSession) {
  return {
    Origin: ORIGIN,
    Cookie: session.cookie,
    'X-CSRF-Token': session.csrf,
  };
}

describe('Admin dashboard — statistics, students, staff, settings, audit (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let superadmin: AuthSession;
  let admin: AuthSession;
  let editor: StaffSession;
  let student: AuthSession;

  beforeAll(async () => {
    captor = new OtpCaptor();
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OTP_SENDER)
      .useValue(captor)
      .compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await wipe(prisma);
    await app.close();
  });

  beforeEach(async () => {
    await wipe(prisma);
    captor.delivered.length = 0;
    superadmin = await createStaffAndLogin(app, prisma, 'SUPERADMIN', 'dash-super');
    admin = await createStaffAndLogin(app, prisma, 'ADMIN', 'dash-admin');
    editor = await createStaffAndLogin(app, prisma, 'EDITOR', 'dash-editor');
    const phone = `989${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    student = await loginStudent(app, captor, phone, 'دانشجوی آزمایشی');
  });

  /* ------------------------------ RBAC ------------------------------ */

  it('rejects students and editors from every administration endpoint', async () => {
    const paths = [
      '/api/v1/admin/stats',
      '/api/v1/admin/users',
      '/api/v1/admin/staff',
      '/api/v1/admin/settings',
      '/api/v1/admin/audit-logs',
      '/api/v1/admin/audit-logs/actions',
    ];
    for (const path of paths) {
      await request(app.getHttpServer()).get(path).set('Cookie', editor.cookie).expect(403);
      await request(app.getHttpServer()).get(path).set('Cookie', student.cookie).expect(403);
      await request(app.getHttpServer()).get(path).expect(401);
    }
    await request(app.getHttpServer())
      .patch('/api/v1/admin/users/x')
      .set(auth(editor))
      .send({ firstName: 'x' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/admin/staff')
      .set(auth(student))
      .send({ email: 'x@raderah.test', firstName: 'x', role: 'EDITOR' })
      .expect(403);
  });

  /* ------------------------------ statistics ------------------------------ */

  it('computes the overview from real database rows', async () => {
    const course = await prisma.course.create({
      data: {
        slug: 'stats-course',
        title: 'دورهٔ آمار',
        description: 'دورهٔ آمار',
        field: 'EXP',
        price: 100_000,
        status: 'PUBLISHED',
      },
    });
    const order = await prisma.order.create({
      data: {
        orderNumber: 'ORD-STATS-1',
        userId: student.userId,
        status: 'PAID',
        subtotal: 100_000,
        total: 100_000,
        paidAt: new Date(),
        items: {
          create: { courseId: course.id, title: 'دورهٔ آمار', unitPrice: 100_000, quantity: 1 },
        },
      },
    });
    const payment = await prisma.payment.create({
      data: {
        orderId: order.id,
        gateway: 'mock',
        authority: 'stats-auth',
        amount: 100_000,
        status: 'VERIFIED',
        verifiedAt: new Date(),
      },
    });
    await prisma.enrollment.create({
      data: { userId: student.userId, courseId: course.id, source: 'PURCHASE' },
    });
    await prisma.article.create({
      data: { slug: 'stats-article', title: 'مقاله', content: '<p>متن</p>', status: 'PUBLISHED' },
    });
    await prisma.educationalFile.create({
      data: {
        title: 'فایل',
        fileName: 'a.pdf',
        originalName: 'a.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 10,
        storageKey: 'files/a.pdf',
        status: 'DRAFT',
        downloadCount: 7,
      },
    });

    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/stats')
      .set('Cookie', admin.cookie)
      .expect(200);
    const body = res.body;
    expect(body.users.students).toBe(1);
    expect(body.users.staff).toBe(3);
    expect(body.users.newStudentsToday).toBe(1);
    expect(body.courses.total).toBe(1);
    expect(body.courses.byStatus.PUBLISHED).toBe(1);
    expect(body.enrollments.total).toBe(1);
    expect(body.enrollments.active).toBe(1);
    expect(body.content.articles.PUBLISHED).toBe(1);
    expect(body.content.files.DRAFT).toBe(1);
    expect(body.content.totalDownloads).toBe(7);
    expect(body.payments.ordersByStatus.PAID).toBe(1);
    expect(body.payments.grossVerified).toBe(100_000);
    expect(body.payments.netRevenue).toBe(100_000);
    expect(body.payments.paidOrders30d).toBe(1);
    expect(body.payments.revenue30d).toBe(100_000);
    expect(body.series).toHaveLength(30);
    expect(body.series[29].revenue).toBe(100_000);
    expect(body.series[29].orders).toBe(1);
    expect(body.series[29].students).toBe(1);
    expect(body.recentActivity.length).toBeGreaterThan(0);
    expect(body.payments.gatewayEnabled).toBe(true);

    // A completed refund lowers the net revenue but not the gross figure.
    await prisma.refund.create({
      data: { paymentId: payment.id, amount: 40_000, status: 'COMPLETED' },
    });
    await prisma.payment.update({ where: { id: payment.id }, data: { status: 'REFUNDED' } });
    const afterRefund = await request(app.getHttpServer())
      .get('/api/v1/admin/stats')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(afterRefund.body.payments.grossVerified).toBe(100_000);
    expect(afterRefund.body.payments.refunded).toBe(40_000);
    expect(afterRefund.body.payments.netRevenue).toBe(60_000);
  });

  /* ------------------------------ students ------------------------------ */

  it('lists, searches, inspects and disables students', async () => {
    const list = await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .query({ role: 'STUDENT' })
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].id).toBe(student.userId);
    expect(list.body.items[0].name).toBe('دانشجوی آزمایشی');
    expect(list.body.items[0]).not.toHaveProperty('otpCodeHash');
    expect(list.body.items[0]).not.toHaveProperty('passwordHash');

    const search = await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .query({ search: 'آزمایشی' })
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(search.body.total).toBe(1);
    const none = await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .query({ search: 'zzz-no-match' })
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(none.body.total).toBe(0);
    expect(none.body.items).toEqual([]);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/admin/users/${student.userId}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(detail.body.id).toBe(student.userId);
    expect(detail.body.enrollments).toEqual([]);
    expect(detail.body.orders).toEqual([]);

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${student.userId}`)
      .set(auth(admin))
      .send({ firstName: 'سارا', lastName: 'محمدی' })
      .expect(200);
    const renamed = await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .query({ role: 'STUDENT' })
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(renamed.body.items[0].name).toBe('سارا محمدی');

    // Disabling ends the student's live sessions immediately.
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${student.userId}`)
      .set(auth(admin))
      .send({ status: 'DISABLED' })
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', student.cookie)
      .expect(401);

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${student.userId}`)
      .set(auth(admin))
      .send({ status: 'ACTIVE' })
      .expect(200);

    // Session revocation is explicit as well.
    const again = await loginStudent(app, captor, '989120000000');
    const revoked = await request(app.getHttpServer())
      .post(`/api/v1/admin/users/${again.userId}/revoke-sessions`)
      .set(auth(admin))
      .expect(200);
    expect(revoked.body.revoked).toBe(1);
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', again.cookie)
      .expect(401);

    // Nobody may disable their own account.
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${admin.userId}`)
      .set(auth(admin))
      .send({ status: 'DISABLED' })
      .expect(409);
  });

  /* -------------------------------- staff -------------------------------- */

  it('creates staff with one-time credentials that can sign in', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/admin/staff')
      .set(auth(admin))
      .send({
        email: 'New.Editor@Raderah.test ',
        firstName: 'ویراستار',
        lastName: 'جدید',
        role: 'EDITOR',
      })
      .expect(201);
    expect(created.body.user.email).toBe('new.editor@raderah.test');
    expect(created.body.user.role).toBe('EDITOR');
    const credentials = created.body.credentials;
    expect(credentials.password).toMatch(/^[A-Z2-7]{20}$/);
    expect(credentials.totpSecret).toMatch(/^[A-Z2-7]{32}$/);
    expect(credentials.otpauthUri).toContain('otpauth://totp/RadeRah%3Anew.editor%40raderah.test');
    expect(credentials.recoveryCodes).toHaveLength(10);

    // Only hashes are stored.
    const row = await prisma.user.findUniqueOrThrow({ where: { email: 'new.editor@raderah.test' } });
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    expect(row.passwordHash).not.toContain(credentials.password);
    expect(row.totpSecretEnc).not.toContain(credentials.totpSecret);
    expect(await prisma.recoveryCode.count({ where: { userId: row.id } })).toBe(10);
    const storedCodes = await prisma.recoveryCode.findMany({ where: { userId: row.id } });
    expect(storedCodes.some((code) => credentials.recoveryCodes.includes(code.codeHash))).toBe(false);

    // The new editor signs in with password + TOTP.
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/admin/login')
      .set('Origin', ORIGIN)
      .send({ email: 'new.editor@raderah.test', password: credentials.password, totpCode: totpCode(credentials.totpSecret) })
      .expect(200);
    const editorSession = sessionFromResponse(login);
    await request(app.getHttpServer())
      .get('/api/v1/admin/courses')
      .set('Cookie', editorSession.cookie)
      .expect(200);

    // Duplicate e-mail is rejected.
    await request(app.getHttpServer())
      .post('/api/v1/admin/staff')
      .set(auth(admin))
      .send({ email: 'new.editor@raderah.test', firstName: 'x', role: 'EDITOR' })
      .expect(409);

    const staffList = await request(app.getHttpServer())
      .get('/api/v1/admin/staff')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(staffList.body.total).toBe(4);
    expect(staffList.body.items.map((item: { role: string }) => item.role)).toEqual(
      expect.arrayContaining(['SUPERADMIN', 'ADMIN', 'EDITOR', 'EDITOR']),
    );
    expect(staffList.body.items.every((item: { id: string }) => item.id !== student.userId)).toBe(true);
  });

  it('enforces the role hierarchy on staff management', async () => {
    // ADMIN may not create or edit ADMIN/SUPERADMIN accounts…
    await request(app.getHttpServer())
      .post('/api/v1/admin/staff')
      .set(auth(admin))
      .send({ email: 'other-admin@raderah.test', firstName: 'x', role: 'ADMIN' })
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/staff/${superadmin.userId}`)
      .set(auth(admin))
      .send({ firstName: 'x' })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/staff/${superadmin.userId}/rotate-credentials`)
      .set(auth(admin))
      .send({})
      .expect(403);
    // …nor change their own role…
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/staff/${admin.userId}`)
      .set(auth(admin))
      .send({ role: 'SUPERADMIN' })
      .expect(403);
    // …and the last active superadmin cannot be demoted or disabled.
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/staff/${superadmin.userId}`)
      .set(auth(superadmin))
      .send({ role: 'ADMIN' })
      .expect(409);
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/staff/${superadmin.userId}`)
      .set(auth(superadmin))
      .send({ status: 'DISABLED' })
      .expect(409);
    // Editors cannot touch staff at all.
    await request(app.getHttpServer())
      .get('/api/v1/admin/staff')
      .set('Cookie', editor.cookie)
      .expect(403);

    // A SUPERADMIN may create another ADMIN, who may then be demoted once a
    // second superadmin exists.
    const promoted = await request(app.getHttpServer())
      .post('/api/v1/admin/staff')
      .set(auth(superadmin))
      .send({ email: 'second-super@raderah.test', firstName: 'دوم', role: 'SUPERADMIN' })
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/staff/${promoted.body.user.id}`)
      .set(auth(superadmin))
      .send({ role: 'ADMIN' })
      .expect(200);
    const demoted = await prisma.user.findUniqueOrThrow({ where: { id: promoted.body.user.id } });
    expect(demoted.role).toBe('ADMIN');

    // Admins may promote/demote editors.
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/staff/${editor.userId}`)
      .set(auth(admin))
      .send({ role: 'EDITOR', firstName: 'ویراستار' })
      .expect(200);
  });

  it('rotates staff credentials once and revokes their sessions', async () => {
    const before = await prisma.session.count({
      where: { userId: editor.userId, revokedAt: null },
    });
    expect(before).toBe(1);

    const rotated = await request(app.getHttpServer())
      .post(`/api/v1/admin/staff/${editor.userId}/rotate-credentials`)
      .set(auth(admin))
      .send({ rotatePassword: true, rotateTotp: true })
      .expect(200);
    expect(rotated.body.credentials.password).toMatch(/^[A-Z2-7]{20}$/);
    expect(rotated.body.credentials.recoveryCodes).toHaveLength(10);
    expect(await prisma.session.count({ where: { userId: editor.userId, revokedAt: null } })).toBe(0);
    await request(app.getHttpServer())
      .get('/api/v1/admin/courses')
      .set('Cookie', editor.cookie)
      .expect(401);

    // The new credentials work; the old password is gone.
    await request(app.getHttpServer())
      .post('/api/v1/auth/admin/login')
      .set('Origin', ORIGIN)
      .send({
        email: editor.email,
        password: rotated.body.credentials.password,
        totpCode: totpCode(rotated.body.credentials.totpSecret),
      })
      .expect(200);

    // Password-only rotation keeps the TOTP factor.
    const passwordOnly = await request(app.getHttpServer())
      .post(`/api/v1/admin/staff/${editor.userId}/rotate-credentials`)
      .set(auth(admin))
      .send({ rotatePassword: true, rotateTotp: false })
      .expect(200);
    expect(passwordOnly.body.credentials.totpSecret).toBe('');
    expect(passwordOnly.body.credentials.recoveryCodes).toEqual([]);
    const relogin = await request(app.getHttpServer())
      .post('/api/v1/auth/admin/login')
      .set('Origin', ORIGIN)
      .send({
        email: editor.email,
        password: passwordOnly.body.credentials.password,
        // The current 30-second code was consumed by the login above and
        // replay of an earlier step is rejected — use the next step, still
        // inside the accepted ±1 window and above the last-used counter.
        totpCode: totpCode(rotated.body.credentials.totpSecret, Date.now() + 30_000),
      })
      .expect(200);
    expect(relogin.body.user.role).toBe('EDITOR');

    await request(app.getHttpServer())
      .post(`/api/v1/admin/staff/${editor.userId}/rotate-credentials`)
      .set(auth(admin))
      .send({ rotatePassword: false, rotateTotp: false })
      .expect(400);
  });

  /* ------------------------------- settings ------------------------------- */

  it('validates, scopes and publishes system settings', async () => {
    const list = await request(app.getHttpServer())
      .get('/api/v1/admin/settings')
      .set('Cookie', admin.cookie)
      .expect(200);
    const keys = list.body.settings.map((setting: { key: string }) => setting.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        'site.supportPhone',
        'site.supportEmail',
        'enrollment.defaultExpiryDays',
        'platform.maintenanceMode',
      ]),
    );
    expect(list.body.settings.find((s: { key: string }) => s.key === 'site.supportPhone').value).toBe('');

    // Persian digits are normalized to the canonical +98 form.
    const phone = await request(app.getHttpServer())
      .post('/api/v1/admin/settings/site.supportPhone')
      .set(auth(admin))
      .send({ value: '۰۹۱۲۱۲۳۴۵۶۷' })
      .expect(200);
    expect(phone.body.setting.value).toBe('989121234567');
    expect(phone.body.setting.isDefault).toBe(false);

    await request(app.getHttpServer())
      .post('/api/v1/admin/settings/site.supportEmail')
      .set(auth(admin))
      .send({ value: 'not-an-email' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/admin/settings/enrollment.defaultExpiryDays')
      .set(auth(admin))
      .send({ value: -1 })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/admin/settings/unknown.key')
      .set(auth(admin))
      .send({ value: 1 })
      .expect(404);
    // Only superadmins toggle maintenance mode.
    await request(app.getHttpServer())
      .post('/api/v1/admin/settings/platform.maintenanceMode')
      .set(auth(admin))
      .send({ value: true })
      .expect(403);

    const publicRes = await request(app.getHttpServer())
      .get('/api/v1/settings/public')
      .expect(200);
    expect(publicRes.body.settings['site.supportPhone']).toBe('989121234567');
    expect(publicRes.body.settings).not.toHaveProperty('enrollment.defaultExpiryDays');
    expect(publicRes.body.settings).not.toHaveProperty('platform.maintenanceMode');

    const reset = await request(app.getHttpServer())
      .post('/api/v1/admin/settings/site.supportPhone/reset')
      .set(auth(admin))
      .expect(200);
    expect(reset.body.setting.value).toBe('');
    expect(reset.body.setting.isDefault).toBe(true);

    const audit = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .query({ action: 'settings.' })
      .set('Cookie', admin.cookie)
      .expect(200);
    // Two successful writes (phone set + reset); every rejected write (400/403/404) is not audited as a change.
    expect(audit.body.total).toBe(2);
    expect(audit.body.items[0].user.id).toBe(admin.userId);
  });

  it('puts the site into maintenance mode for the public while staff keep access', async () => {
    await prisma.course.create({
      data: { slug: 'maint', title: 'دوره', description: 'دوره', field: 'EXP', price: 0, status: 'PUBLISHED' },
    });
    await request(app.getHttpServer()).get('/api/v1/courses').expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/admin/settings/platform.maintenanceMode')
      .set(auth(superadmin))
      .send({ value: true })
      .expect(200);

    const blocked = await request(app.getHttpServer()).get('/api/v1/courses').expect(503);
    expect(blocked.body.message).toContain('نگهداری');
    await request(app.getHttpServer()).get('/api/v1/categories').expect(503);
    await request(app.getHttpServer())
      .get('/api/v1/enrollments/me')
      .set('Cookie', student.cookie)
      .expect(503);

    // Health, authentication, administration and gateway callbacks stay up.
    await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .set('Origin', ORIGIN)
      .send({ phone: '989120000001' })
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/admin/stats')
      .set('Cookie', admin.cookie)
      .expect(200);
    await request(app.getHttpServer()).get('/api/v1/payments/callback/mock?Authority=x').expect(302);

    await request(app.getHttpServer())
      .post('/api/v1/admin/settings/platform.maintenanceMode')
      .set(auth(superadmin))
      .send({ value: false })
      .expect(200);
    await request(app.getHttpServer()).get('/api/v1/courses').expect(200);
  });

  it('applies enrollment settings to new enrollments', async () => {
    const course = await prisma.course.create({
      data: { slug: 'free-course', title: 'دورهٔ رایگان', description: 'دوره', field: 'EXP', price: 0, status: 'PUBLISHED' },
    });

    await request(app.getHttpServer())
      .post('/api/v1/admin/settings/enrollment.defaultExpiryDays')
      .set(auth(admin))
      .send({ value: 10 })
      .expect(200);
    const enrolled = await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set(auth(student))
      .send({ courseId: course.id })
      .expect(201);
    const tenDays = 10 * 86_400_000;
    const remaining = new Date(enrolled.body.expiresAt).getTime() - Date.now();
    expect(remaining).toBeGreaterThan(tenDays - 60_000);
    expect(remaining).toBeLessThanOrEqual(tenDays);

    await request(app.getHttpServer())
      .post('/api/v1/admin/settings/enrollment.allowFreeSelfEnrollment')
      .set(auth(admin))
      .send({ value: false })
      .expect(200);
    await prisma.enrollment.deleteMany({ where: { userId: student.userId } });
    const blocked = await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set(auth(student))
      .send({ courseId: course.id })
      .expect(403);
    expect(blocked.body.message).toContain('غیرفعال');
  });

  /* ------------------------------- audit logs ------------------------------- */

  it('filters and paginates the audit log', async () => {
    for (let index = 0; index < 3; index += 1) {
      await request(app.getHttpServer())
        .patch(`/api/v1/admin/users/${student.userId}`)
        .set(auth(admin))
        .send({ firstName: `نام ${index}` })
        .expect(200);
    }
    const all = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(all.body.total).toBeGreaterThanOrEqual(3);

    const filtered = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .query({ action: 'admin.user_updated', limit: 2 })
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(filtered.body.total).toBe(3);
    expect(filtered.body.items).toHaveLength(2);
    expect(filtered.body.totalPages).toBe(2);
    expect(filtered.body.items[0].action).toBe('admin.user_updated');
    expect(filtered.body.items[0].entityId).toBe(student.userId);
    expect(new Date(filtered.body.items[0].createdAt).getTime()).toBeGreaterThanOrEqual(
      new Date(filtered.body.items[1].createdAt).getTime(),
    );

    const prefix = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .query({ action: 'admin.' })
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(prefix.body.items.every((entry: { action: string }) => entry.action.startsWith('admin.'))).toBe(true);

    const byUser = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .query({ userId: student.userId })
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(byUser.body.items.every((entry: { userId?: string; user: { id: string } | null }) => entry.user?.id === student.userId)).toBe(true);

    const actions = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs/actions')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(actions.body.actions).toContain('admin.user_updated');
    expect(actions.body.actions).toContain('auth.login_admin_success');
  });
});
