import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OTP_SENDER } from '../src/auth/otp-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SpotplayerClient } from '../src/spotplayer/spotplayer.client.js';
import { SMS_PROVIDER, type SmsProvider, type SmsResult } from '../src/notifications/providers/sms.provider.js';
import { NotificationService } from '../src/notifications/notification.service.js';
import { NotificationWorker } from '../src/jobs/notification.worker.js';
import {
  createStaffAndLogin,
  loginStudent,
  ORIGIN,
  OtpCaptor,
  type AuthSession,
} from './helpers.js';

class FakeSmsProvider implements SmsProvider {
  readonly name = 'fake';
  sent: Array<{ to: string; text: string }> = [];
  failTimes = 0;

  async send(to: string, text: string): Promise<SmsResult> {
    if (this.failTimes > 0) {
      this.failTimes -= 1;
      throw new Error('gateway busy');
    }
    this.sent.push({ to, text });
    return { messageId: `fake-${this.sent.length}` };
  }
}

class FakeSpotplayer {
  enabled = true;
  updateCalls = 0;
  isEnabled() { return this.enabled; }
  isConfigured() { return this.enabled; }
  async createLicense() { return { _id: 'sp-lic-1', key: 'sp-key-1', url: '/x/' }; }
  async updateLicense() { this.updateCalls += 1; return { ok: true }; }
  async getCourse(id: string) { return { _id: id, name: 'Course' }; }
}

async function wipe(prisma: PrismaService) {
  await prisma.supportRequest.deleteMany({});
  await prisma.notificationLog.deleteMany({});
  await prisma.notificationTemplate.deleteMany({});
  await prisma.otpRequest.deleteMany({});
  await prisma.spotPlayerLicense.deleteMany({});
  await prisma.lessonProgress.deleteMany({});
  await prisma.review.deleteMany({});
  await prisma.enrollment.deleteMany({});
  await prisma.lesson.deleteMany({});
  await prisma.courseSection.deleteMany({});
  await prisma.course.deleteMany({});
  await prisma.category.deleteMany({});
  await prisma.session.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.user.deleteMany({});
}

function auth(session: AuthSession) {
  return { Origin: ORIGIN, Cookie: session.cookie, 'X-CSRF-Token': session.csrf };
}

describe('Notifications (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let sms: FakeSmsProvider;
  let notifications: NotificationService;
  let worker: NotificationWorker;
  let admin: AuthSession;
  let editor: AuthSession;
  let superadmin: AuthSession;
  let student: AuthSession;
  let studentWithPhoneOnly: AuthSession;
  let courseId: string;

  beforeAll(async () => {
    captor = new OtpCaptor();
    sms = new FakeSmsProvider();
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OTP_SENDER)
      .useValue(captor)
      .overrideProvider(SMS_PROVIDER)
      .useValue(sms)
      .overrideProvider(SpotplayerClient)
      .useValue(new FakeSpotplayer())
      .compile();
    app = fixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    notifications = app.get(NotificationService);
    worker = app.get(NotificationWorker);
  });

  afterAll(async () => {
    await wipe(prisma);
    await app.close();
  });

  beforeEach(async () => {
    await wipe(prisma);
    // Re-seed the built-in templates (the wipe above removed administrator edits).
    notifications.invalidateTemplates();
    await notifications.ensureTemplates();
    captor.delivered.length = 0;
    sms.sent.length = 0;
    sms.failTimes = 0;
    admin = await createStaffAndLogin(app, prisma, 'ADMIN', 'ntf-admin');
    editor = await createStaffAndLogin(app, prisma, 'EDITOR', 'ntf-editor');
    superadmin = await createStaffAndLogin(app, prisma, 'SUPERADMIN', 'ntf-super');
    const phoneA = `9891${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
    const phoneB = `9891${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
    studentWithPhoneOnly = await loginStudent(app, captor, phoneA, 'دانشجوی فقط موبایل');
    student = await loginStudent(app, captor, phoneB, 'دانشجوی دارای ایمیل');
    await prisma.user.update({ where: { id: student.userId }, data: { email: 'student@example.com' } });
    const created = await prisma.course.create({
      data: {
        slug: 'ntf-course',
        title: 'دورهٔ اعلان‌ها',
        description: 'دوره',
        field: 'EXP',
        price: 0,
        status: 'PUBLISHED',
        spotplayerCourseId: 'sp-course-1',
      },
    });
    courseId = created.id;
    const section = await prisma.courseSection.create({ data: { courseId, title: 'فصل' } });
    await prisma.lesson.create({
      data: { courseId, sectionId: section.id, title: 'درس', isFreePreview: true, spotplayerLessonKey: 'sp-item-1' },
    });
  });

  /* ------------------------------ triggers ------------------------------ */

  it('confirms a free enrollment by SMS and sends access instructions by e-mail', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set(auth(student))
      .send({ courseId })
      .expect(201);

    const logs = await prisma.notificationLog.findMany({ orderBy: { createdAt: 'asc' } });
    expect(logs.map((l) => l.templateKey).sort()).toEqual(['course.access', 'enrollment.confirmed']);
    const confirmation = logs.find((l) => l.templateKey === 'enrollment.confirmed')!;
    expect(confirmation.channel).toBe('SMS');
    expect(confirmation.status).toBe('SENT');
    expect(confirmation.recipient).toBe((await prisma.user.findUniqueOrThrow({ where: { id: student.userId } })).phone);
    expect(confirmation.body).toContain('دورهٔ اعلان‌ها');
    expect(confirmation.body).not.toContain('{{');
    expect(sms.sent.some((m) => m.text.includes('دورهٔ اعلان‌ها'))).toBe(true);

    const access = logs.find((l) => l.templateKey === 'course.access')!;
    expect(access.channel).toBe('EMAIL');
    expect(access.recipient).toBe('student@example.com');
    expect(access.status).toBe('SENT');
    expect(access.subject).toContain('دورهٔ اعلان‌ها');
  });

  it('records a FAILED row when the recipient has no e-mail address', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set(auth(studentWithPhoneOnly))
      .send({ courseId })
      .expect(201);
    const access = await prisma.notificationLog.findFirstOrThrow({
      where: { templateKey: 'course.access', userId: studentWithPhoneOnly.userId },
    });
    expect(access.status).toBe('FAILED');
    expect(access.lastError).toBe('recipient_missing');
    expect(access.attempts).toBe(0);
  });

  it('sends the purchase receipt after a verified payment', async () => {
    await prisma.course.update({ where: { id: courseId }, data: { price: 250_000 } });
    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [courseId] })
      .expect(201);
    const pay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .send({})
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/payments/callback/mock')
      .query({ Authority: pay.body.authority, Status: 'OK' })
      .expect(302);

    const receipt = await prisma.notificationLog.findFirstOrThrow({
      where: { templateKey: 'payment.success', userId: student.userId },
    });
    expect(receipt.status).toBe('SENT');
    expect(receipt.body).toContain('۲۵۰٬۰۰۰');
    expect(receipt.body).toContain(order.body.orderNumber);
    expect(receipt.body).toContain(`MOCKREF-${order.body.orderNumber}`);
    expect(await prisma.notificationLog.count({ where: { templateKey: 'course.access', userId: student.userId } })).toBe(1);
  });

  /* ------------------------------- OTP ------------------------------- */

  it('delivers OTPs through the SMS provider without ever storing the code', async () => {
    const code = '246810';
    const result = await notifications.sendTransient({
      templateKey: 'auth.otp',
      phone: '989120000099',
      userId: student.userId,
      variables: { code, minutes: 5 },
      entityType: 'otp',
    });
    expect(result.status).toBe('SENT');
    const sent = sms.sent[sms.sent.length - 1];
    expect(sent.text).toContain(code);
    expect(sent.text).toContain('دقیقه');

    const row = await prisma.notificationLog.findFirstOrThrow({ where: { templateKey: 'auth.otp' } });
    expect(row.body).toBeNull();
    expect(row.status).toBe('SENT');
    expect(row.providerId).toBe('fake-' + sms.sent.length);
    const raw = JSON.stringify(row);
    expect(raw).not.toContain(code);
  });

  /* --------------------------- retries & back-off --------------------------- */

  it('retries with back-off and gives up after the configured attempts', async () => {
    const row = await notifications.enqueue({
      templateKey: 'enrollment.confirmed',
      userId: student.userId,
      variables: { courseTitle: 'دوره', expiry: '' },
    });
    expect(row!.status).toBe('PENDING');

    sms.failTimes = 1;
    expect(await notifications.deliver(row!)).toBe('PENDING');
    const afterFirst = await prisma.notificationLog.findUniqueOrThrow({ where: { id: row!.id } });
    expect(afterFirst.attempts).toBe(1);
    expect(afterFirst.status).toBe('PENDING');
    expect(afterFirst.lastError).toContain('gateway busy');
    expect(afterFirst.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 30_000);

    // Not due yet → the dispatcher leaves it alone.
    const skipped = await notifications.dispatchDue();
    expect(skipped.processed).toBe(0);

    await prisma.notificationLog.update({ where: { id: row!.id }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
    const second = await notifications.dispatchDue();
    expect(second).toEqual({ processed: 1, sent: 1, failed: 0 });
    const afterSecond = await prisma.notificationLog.findUniqueOrThrow({ where: { id: row!.id } });
    expect(afterSecond.status).toBe('SENT');
    expect(afterSecond.attempts).toBe(2);
    expect(afterSecond.lastError).toBeNull();
    expect(afterSecond.sentAt).toBeTruthy();

    // Exhaustion: three consecutive failures with the default max of 3.
    const doomed = await notifications.enqueue({
      templateKey: 'enrollment.confirmed',
      userId: student.userId,
      variables: { courseTitle: 'دوره', expiry: '' },
    });
    sms.failTimes = 10;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await prisma.notificationLog.update({ where: { id: doomed!.id }, data: { nextAttemptAt: new Date(0) } });
      await notifications.deliver(await prisma.notificationLog.findUniqueOrThrow({ where: { id: doomed!.id } }));
    }
    const exhausted = await prisma.notificationLog.findUniqueOrThrow({ where: { id: doomed!.id } });
    expect(exhausted.status).toBe('FAILED');
    expect(exhausted.attempts).toBe(3);
    expect(exhausted.lastError).toContain('gateway busy');
    // A non-retryable provider error fails immediately.
    const immediate = await notifications.enqueue({ templateKey: 'enrollment.confirmed', userId: student.userId, variables: {} });
    await prisma.notificationLog.update({ where: { id: immediate!.id }, data: { recipient: '' } });
    expect(await notifications.deliver(await prisma.notificationLog.findUniqueOrThrow({ where: { id: immediate!.id } }))).toBe('FAILED');
  });

  it('runs delivery and maintenance sweeps from the worker tick', async () => {
    await prisma.notificationLog.create({
      data: {
        templateKey: 'enrollment.confirmed',
        channel: 'SMS',
        recipient: '989120000123',
        body: 'پیام در انتظار',
        status: 'PENDING',
        maxAttempts: 3,
        nextAttemptAt: new Date(Date.now() - 60_000),
      },
    });
    // An expired enrollment and an expired license awaiting remote revocation.
    const license = await prisma.spotPlayerLicense.create({
      data: {
        userId: student.userId,
        courseId,
        spotplayerCourseId: 'sp-course-1',
        spotplayerLicenseId: 'sp-lic-old',
        status: 'ACTIVE',
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    await prisma.enrollment.create({
      data: { userId: student.userId, courseId, status: 'ACTIVE', expiresAt: new Date(Date.now() - 60_000) },
    });
    const fakeSpot = app.get(SpotplayerClient) as unknown as FakeSpotplayer;
    fakeSpot.updateCalls = 0;

    await worker.tick();
    expect(await prisma.notificationLog.count({ where: { status: 'SENT' } })).toBe(1);
    expect((await prisma.enrollment.findFirstOrThrow({ where: { userId: student.userId } })).status).toBe('EXPIRED');
    const swept = await prisma.spotPlayerLicense.findUniqueOrThrow({ where: { id: license.id } });
    expect(swept.status).toBe('EXPIRED');
    expect(swept.remoteRevokedAt).toBeTruthy();
    expect(fakeSpot.updateCalls).toBe(1);

    // Second pass: nothing left to revoke remotely.
    await worker.tick();
    expect(fakeSpot.updateCalls).toBe(1);
  });

  /* -------------------------------- admin -------------------------------- */

  it('lists masked deliveries with status counts and enforces RBAC', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set(auth(student))
      .send({ courseId })
      .expect(201);

    const list = await request(app.getHttpServer())
      .get('/api/v1/admin/notifications')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(list.body.total).toBe(2);
    expect(list.body.byStatus.SENT).toBe(2);
    const smsRow = list.body.items.find((i: { templateKey: string }) => i.templateKey === 'enrollment.confirmed');
    expect(smsRow.recipient).toMatch(/^9891\*{3}\d{3}$/);
    expect(smsRow.recipient).not.toBe((await prisma.user.findUniqueOrThrow({ where: { id: student.userId } })).phone);
    expect(smsRow.body).toContain('دورهٔ اعلان‌ها');

    const filtered = await request(app.getHttpServer())
      .get('/api/v1/admin/notifications')
      .query({ channel: 'EMAIL' })
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(filtered.body.total).toBe(1);
    expect(filtered.body.items[0].channel).toBe('EMAIL');
    expect(filtered.body.items[0].recipient).toBe('st***@example.com');

    await request(app.getHttpServer()).get('/api/v1/admin/notifications').set('Cookie', editor.cookie).expect(403);
    await request(app.getHttpServer()).get('/api/v1/admin/notifications').expect(401);
  });

  it('resends a failed delivery and rejects resending one-time content', async () => {
    const failed = await prisma.notificationLog.create({
      data: {
        templateKey: 'enrollment.confirmed',
        channel: 'SMS',
        recipient: '989120000777',
        body: 'پیام ناموفق',
        status: 'FAILED',
        attempts: 3,
        maxAttempts: 3,
        lastError: 'x',
      },
    });
    const resent = await request(app.getHttpServer())
      .post(`/api/v1/admin/notifications/${failed.id}/resend`)
      .set(auth(admin))
      .expect(200);
    expect(resent.body).toEqual({ ok: true });
    const row = await prisma.notificationLog.findUniqueOrThrow({ where: { id: failed.id } });
    expect(row.status).toBe('SENT');
    expect(row.attempts).toBe(1);

    const otp = await prisma.notificationLog.create({
      data: { templateKey: 'auth.otp', channel: 'SMS', recipient: '989120000777', body: null, status: 'FAILED', maxAttempts: 1, attempts: 1 },
    });
    await request(app.getHttpServer())
      .post(`/api/v1/admin/notifications/${otp.id}/resend`)
      .set(auth(admin))
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/admin/notifications/nope/resend')
      .set(auth(admin))
      .expect(404);
  });

  it('edits templates safely and reports provider status without secrets', async () => {
    const templates = await request(app.getHttpServer())
      .get('/api/v1/admin/notifications/templates')
      .set('Cookie', admin.cookie)
      .expect(200);
    const keys = templates.body.templates.map((t: { key: string }) => t.key);
    expect(keys).toEqual(expect.arrayContaining(['auth.otp', 'enrollment.confirmed', 'payment.success', 'course.access', 'security.recovery_used']));
    expect(templates.body.templates.find((t: { key: string }) => t.key === 'auth.otp').storeBody).toBe(false);

    // Unknown placeholders are rejected…
    await request(app.getHttpServer())
      .patch('/api/v1/admin/notifications/templates/payment.success')
      .set(auth(admin))
      .send({ body: 'مبلغ {{hacked}} تومان' })
      .expect(400);
    // …valid edits are stored and used immediately.
    await request(app.getHttpServer())
      .patch('/api/v1/admin/notifications/templates/payment.success')
      .set(auth(admin))
      .send({ body: 'پرداخت {{amount}} تومان ثبت شد (ویرایش مدیر)' })
      .expect(200);
    await notifications.enqueueAndDispatch({ templateKey: 'payment.success', phone: '989120000555', variables: { amount: '۱۰۰' } });
    expect(sms.sent[sms.sent.length - 1].text).toBe('پرداخت ۱۰۰ تومان ثبت شد (ویرایش مدیر)');

    // Disabling a template stops new notifications for it.
    await request(app.getHttpServer())
      .patch('/api/v1/admin/notifications/templates/payment.failed')
      .set(auth(admin))
      .send({ enabled: false })
      .expect(200);
    expect(await notifications.enqueue({ templateKey: 'payment.failed', phone: '989120000555', variables: {} })).toBeNull();

    const status = await request(app.getHttpServer())
      .get('/api/v1/admin/notifications/status')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(status.body.sms).toEqual({ provider: 'fake', configured: true });
    expect(status.body.otpDelivery).toBe('none');
    expect(JSON.stringify(status.body)).not.toMatch(/apiKey|KAVENEGAR|secret/i);

    // Manual dispatch and the provider test are privileged operations.
    await request(app.getHttpServer())
      .post('/api/v1/admin/notifications/dispatch')
      .set(auth(admin))
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/admin/notifications/test')
      .set(auth(admin))
      .send({ to: '09121234567' })
      .expect(403);
    const test = await request(app.getHttpServer())
      .post('/api/v1/admin/notifications/test')
      .set(auth(superadmin))
      .send({ to: '09121234567' })
      .expect(200);
    expect(test.body).toEqual({ ok: true, channel: 'SMS', provider: 'fake', messageId: expect.any(String) });
    expect(sms.sent[sms.sent.length - 1].to).toBe('989121234567');
  });
});

describe('template rendering (unit)', () => {
  it('fills variables and blanks missing ones', async () => {
    const { NotificationService } = await import('../src/notifications/notification.service.js');
    const service = Object.create(NotificationService.prototype) as NotificationService;
    const out = service.render(
      { title: 'سلام {{name}}', body: 'کد: {{ code }} / دوره: {{course}} / خالی: {{missing}}' },
      { code: '123456', course: 'ریاضی' },
    );
    expect(out.subject).toBe('سلام ');
    expect(out.body).toBe('کد: 123456 / دوره: ریاضی / خالی: ');
  });

  it('masks phone numbers and e-mails', async () => {
    const { maskRecipient } = await import('../src/notifications/notification.service.js');
    expect(maskRecipient('989121234567')).toBe('9891***567');
    expect(maskRecipient('someone@example.com')).toBe('so***@example.com');
    expect(maskRecipient('')).toBe('');
  });

  it('formats Jalali dates and Persian amounts', async () => {
    const { formatJalaliDate, faAmount } = await import('../src/common/jalali.js');
    expect(formatJalaliDate(new Date(2026, 11, 29))).toBe('۸ دی ۱۴۰۵');
    expect(faAmount(2500000)).toBe('۲٬۵۰۰٬۰۰۰');
  });
});
