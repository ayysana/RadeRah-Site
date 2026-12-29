import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OTP_SENDER } from '../src/auth/otp-sender.js';
import { totpCode } from '../src/common/crypto.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  createStaffAndLogin,
  loginStudent,
  ORIGIN,
  OtpCaptor,
  type AuthSession,
} from './helpers.js';

async function wipe(prisma: PrismaService) {
  await prisma.otpRequest.deleteMany({});
  await prisma.notification.deleteMany({});
  await prisma.systemSetting.deleteMany({});
  await prisma.refund.deleteMany({});
  await prisma.invoice.deleteMany({});
  await prisma.payment.deleteMany({});
  await prisma.orderItem.deleteMany({});
  await prisma.order.deleteMany({});
  await prisma.educationalFile.deleteMany({});
  await prisma.article.deleteMany({});
  await prisma.contentCategory.deleteMany({});
  await prisma.spotPlayerLicense.deleteMany({});
  await prisma.lessonProgress.deleteMany({});
  await prisma.review.deleteMany({});
  await prisma.enrollment.deleteMany({});
  await prisma.lesson.deleteMany({});
  await prisma.courseSection.deleteMany({});
  await prisma.course.deleteMany({});
  await prisma.category.deleteMany({});
  await prisma.instructor.deleteMany({});
  await prisma.recoveryCode.deleteMany({});
  await prisma.session.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.user.deleteMany({});
}

function auth(session: AuthSession) {
  return {
    Origin: ORIGIN,
    Cookie: session.cookie,
    'X-CSRF-Token': session.csrf,
  };
}

describe('Admin dashboard (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let superadmin: AuthSession;
  let admin: AuthSession;
  let editor: AuthSession;
  let student: AuthSession;

  beforeAll(async () => {
    captor = new OtpCaptor();
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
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
    superadmin = await createStaffAndLogin(app, prisma, 'SUPERADMIN', 'root');
    admin = await createStaffAndLogin(app, prisma, 'ADMIN', 'admin');
    editor = await createStaffAndLogin(app, prisma, 'EDITOR', 'editor');
    const phone = `989${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    student = await loginStudent(app, captor, phone, 'دانشجوی آزمایشی');
  });

  it('enforces RBAC on admin endpoints', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/stats').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/admin/stats')
      .set(auth(student))
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/admin/stats')
      .set(auth(editor))
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/admin/stats')
      .set(auth(admin))
      .expect(200);
  });

  it('returns real dashboard statistics', async () => {
    const course = await prisma.course.create({
      data: {
        slug: 'stats-course',
        title: 'دورهٔ آمار',
        description: 'توضیح',
        field: 'EXP',
        price: 250_000,
        status: 'PUBLISHED',
      },
    });
    await prisma.enrollment.create({
      data: { userId: student.userId, courseId: course.id, status: 'ACTIVE', source: 'PURCHASE' },
    });
    await prisma.order.create({
      data: {
        orderNumber: 'ORD-STATS-1',
        userId: student.userId,
        status: 'PAID',
        subtotal: 250_000,
        total: 250_000,
        paidAt: new Date(),
      },
    });

    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/stats')
      .set(auth(admin))
      .expect(200);

    expect(res.body.users.total).toBe(4);
    expect(res.body.users.byRole).toEqual({
      STUDENT: 1,
      EDITOR: 1,
      ADMIN: 1,
      SUPERADMIN: 1,
    });
    expect(res.body.courses).toEqual({ total: 1, published: 1, draft: 0, archived: 0 });
    expect(res.body.enrollments).toEqual({ total: 1, active: 1 });
    expect(res.body.orders.paidCount).toBe(1);
    expect(res.body.orders.revenue).toBe(250_000);
    expect(res.body.recent.orders).toHaveLength(1);
    expect(res.body.recent.orders[0].orderNumber).toBe('ORD-STATS-1');
  });

  it('lists, searches and inspects users', async () => {
    const list = await request(app.getHttpServer())
      .get('/api/v1/admin/users?role=STUDENT')
      .set(auth(admin))
      .expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].role).toBe('STUDENT');

    const search = await request(app.getHttpServer())
      .get('/api/v1/admin/users?search=دانشجوی')
      .set(auth(admin))
      .expect(200);
    expect(search.body.total).toBe(1);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/admin/users/${student.userId}`)
      .set(auth(admin))
      .expect(200);
    expect(detail.body.id).toBe(student.userId);
    expect(detail.body.enrollments).toEqual([]);

    await request(app.getHttpServer())
      .get('/api/v1/admin/users/does-not-exist')
      .set(auth(admin))
      .expect(404);
  });

  it('updates a user and revokes sessions when disabled', async () => {
    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${student.userId}`)
      .set(auth(admin))
      .send({ firstName: 'سارا', lastName: 'محمدی' })
      .expect(200);
    expect(updated.body.name).toBe('سارا محمدی');

    // student can still use their session
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set(auth(student))
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${student.userId}`)
      .set(auth(admin))
      .send({ status: 'DISABLED' })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set(auth(student))
      .expect(401);
  });

  it('restricts role changes to superadmin and protects the last superadmin', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${student.userId}`)
      .set(auth(admin))
      .send({ role: 'EDITOR' })
      .expect(403);

    const promoted = await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${student.userId}`)
      .set(auth(superadmin))
      .send({ role: 'EDITOR' })
      .expect(200);
    expect(promoted.body.role).toBe('EDITOR');

    // cannot demote self
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${superadmin.userId}`)
      .set(auth(superadmin))
      .send({ role: 'ADMIN' })
      .expect(400);

    // cannot disable the only superadmin
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${superadmin.userId}`)
      .set(auth(admin))
      .send({ status: 'DISABLED' })
      .expect(400);
  });

  it('lets an admin revoke another user sessions', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/admin/users/${student.userId}/revoke-sessions`)
      .set(auth(admin))
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set(auth(student))
      .expect(401);
  });

  it('creates staff with one-time credentials and enforces role limits', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/staff')
      .set(auth(admin))
      .send({ email: 'new-admin@raderah.test', role: 'ADMIN' })
      .expect(403);

    const created = await request(app.getHttpServer())
      .post('/api/v1/admin/staff')
      .set(auth(admin))
      .send({ email: 'new-editor@raderah.test', role: 'EDITOR', firstName: 'نیما' })
      .expect(201);
    expect(created.body.credentials.password).toBeTruthy();
    expect(created.body.credentials.totpSecret).toBeTruthy();
    expect(created.body.credentials.recoveryCodes).toHaveLength(10);
    expect(created.body.user.role).toBe('EDITOR');

    // credentials work for login
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/admin/login')
      .set('Origin', ORIGIN)
      .send({
        email: 'new-editor@raderah.test',
        password: created.body.credentials.password,
        totpCode: totpCode(created.body.credentials.totpSecret),
      })
      .expect(200);
    expect(login.body.user.role).toBe('EDITOR');

    // duplicate email rejected
    await request(app.getHttpServer())
      .post('/api/v1/admin/staff')
      .set(auth(superadmin))
      .send({ email: 'new-editor@raderah.test', role: 'EDITOR' })
      .expect(409);
  });

  it('restricts staff role changes and deletion to superadmin', async () => {
    const staff = await request(app.getHttpServer())
      .post('/api/v1/admin/staff')
      .set(auth(superadmin))
      .send({ email: 'staff@raderah.test', role: 'EDITOR' })
      .expect(201);
    const staffId = staff.body.user.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/staff/${staffId}`)
      .set(auth(admin))
      .send({ role: 'ADMIN' })
      .expect(403);

    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/admin/staff/${staffId}`)
      .set(auth(superadmin))
      .send({ role: 'ADMIN' })
      .expect(200);
    expect(updated.body.role).toBe('ADMIN');

    await request(app.getHttpServer())
      .delete(`/api/v1/admin/staff/${staffId}`)
      .set(auth(admin))
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/admin/staff/${staffId}`)
      .set(auth(superadmin))
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/admin/users/${staffId}`)
      .set(auth(admin))
      .expect(404);
  });

  it('records and filters audit logs', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${student.userId}`)
      .set(auth(admin))
      .send({ firstName: 'علی' })
      .expect(200);

    const logs = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs?action=admin.user_updated')
      .set(auth(admin))
      .expect(200);
    expect(logs.body.total).toBeGreaterThanOrEqual(1);
    expect(logs.body.items[0].action).toBe('admin.user_updated');
    expect(logs.body.items[0].user.id).toBe(admin.userId);
  });

  it('manages system settings', async () => {
    const initial = await request(app.getHttpServer())
      .get('/api/v1/admin/settings')
      .set(auth(admin))
      .expect(200);
    expect(initial.body.some((s: { key: string }) => s.key === 'site.title')).toBe(true);

    await request(app.getHttpServer())
      .put('/api/v1/admin/settings/site.announcement')
      .set(auth(admin))
      .send({ value: 'ثبت‌نام ترم جدید آغاز شد', description: 'اطلاعیه' })
      .expect(200);

    const after = await request(app.getHttpServer())
      .get('/api/v1/admin/settings')
      .set(auth(admin))
      .expect(200);
    const announcement = after.body.find(
      (s: { key: string }) => s.key === 'site.announcement',
    );
    expect(announcement.value).toBe('ثبت‌نام ترم جدید آغاز شد');
    expect(announcement.isDefault).toBe(false);

    await request(app.getHttpServer())
      .put('/api/v1/admin/settings/1bad key')
      .set(auth(admin))
      .send({ value: 'x' })
      .expect(400);

    await request(app.getHttpServer())
      .delete('/api/v1/admin/settings/site.announcement')
      .set(auth(admin))
      .expect(200);

    const final = await request(app.getHttpServer())
      .get('/api/v1/admin/settings')
      .set(auth(admin))
      .expect(200);
    const reset = final.body.find((s: { key: string }) => s.key === 'site.announcement');
    expect(reset.isDefault).toBe(true);
  });
});
