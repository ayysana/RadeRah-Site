import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OTP_SENDER } from '../src/auth/otp-sender.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import {
  EMAIL_PROVIDER_CLIENT,
  type EmailMessage,
  type EmailProvider,
  type EmailSendResult,
} from '../src/notifications/providers/email.provider.js';
import {
  SMS_PROVIDER_CLIENT,
  SmsProviderError,
  type SmsMessage,
  type SmsProvider,
  type SmsSendResult,
} from '../src/notifications/providers/sms.provider.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  createStaffAndLogin,
  loginStudent,
  ORIGIN,
  OtpCaptor,
  type AuthSession,
} from './helpers.js';

class FakeSmsProvider implements SmsProvider {
  readonly name = 'fake-sms';
  readonly configured = true;
  readonly sent: Array<{ phone: string; message: string }> = [];
  failNext = 0;

  async send(message: SmsMessage): Promise<SmsSendResult> {
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new SmsProviderError('fake_failure', 'SMS gateway down');
    }
    this.sent.push({ phone: message.phone, message: message.message });
    return { providerMessageId: `fake-sms-${this.sent.length}` };
  }
}

class FakeEmailProvider implements EmailProvider {
  readonly name = 'fake-email';
  readonly configured = true;
  readonly sent: Array<{ to: string; subject: string; text: string }> = [];
  failNext = 0;

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error('SMTP gateway down');
    }
    this.sent.push({
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
    return { providerMessageId: `fake-email-${this.sent.length}` };
  }
}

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

describe('Notifications & communication (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let notifications: NotificationsService;
  let captor: OtpCaptor;
  let sms: FakeSmsProvider;
  let email: FakeEmailProvider;
  let admin: AuthSession;
  let editor: AuthSession;
  let student: AuthSession;
  let studentPhone: string;

  beforeAll(async () => {
    captor = new OtpCaptor();
    sms = new FakeSmsProvider();
    email = new FakeEmailProvider();
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OTP_SENDER)
      .useValue(captor)
      .overrideProvider(SMS_PROVIDER_CLIENT)
      .useValue(sms)
      .overrideProvider(EMAIL_PROVIDER_CLIENT)
      .useValue(email)
      .compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    notifications = app.get(NotificationsService);
  });

  afterAll(async () => {
    await wipe(prisma);
    await app.close();
  });

  beforeEach(async () => {
    await wipe(prisma);
    // Re-seed templates from the Persian defaults for each test.
    await prisma.notificationTemplate.deleteMany({});
    await notifications.seedTemplates();
    captor.delivered.length = 0;
    sms.sent.length = 0;
    sms.failNext = 0;
    email.sent.length = 0;
    email.failNext = 0;

    admin = await createStaffAndLogin(app, prisma, 'ADMIN', 'notif-admin');
    editor = await createStaffAndLogin(app, prisma, 'EDITOR', 'notif-editor');
    studentPhone = `989${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    student = await loginStudent(app, captor, studentPhone, 'سارا دانشجو');
  });

  async function createCourse(slug: string, title: string, price: number) {
    return prisma.course.create({
      data: {
        slug,
        title,
        description: 'دورهٔ آزمایشی اعلان‌ها',
        field: 'EXP',
        price,
        status: 'PUBLISHED',
      },
    });
  }

  it('enforces RBAC and reports provider status without exposing secrets', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/notifications/status')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/admin/notifications/status')
      .set(auth(student))
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/admin/notifications/status')
      .set(auth(editor))
      .expect(403);

    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/notifications/status')
      .set(auth(admin))
      .expect(200);
    expect(res.body.sms).toEqual({ provider: 'fake-sms', configured: true });
    expect(res.body.email).toEqual({ provider: 'fake-email', configured: true });
    expect(res.body.otpDelivery).toBe('none');
    expect(JSON.stringify(res.body)).not.toMatch(/apiKey|password|secret/i);

    await request(app.getHttpServer())
      .get('/api/v1/admin/notifications')
      .set(auth(editor))
      .expect(403);
    const list = await request(app.getHttpServer())
      .get('/api/v1/admin/notifications')
      .set(auth(admin))
      .expect(200);
    expect(list.body.items).toEqual([]);
    expect(list.body.total).toBe(0);
  });

  it('seeds Persian templates and lets admins edit them', async () => {
    const templates = await request(app.getHttpServer())
      .get('/api/v1/admin/notifications/templates')
      .set(auth(admin))
      .expect(200);
    const keys = (templates.body as Array<{ key: string }>).map((t) => t.key);
    expect(keys).toContain('enrollment_confirmed');
    expect(keys).toContain('payment_success');
    expect(keys).toContain('payment_receipt');
    const enrollment = (templates.body as Array<{ key: string; body: string }>).find(
      (t) => t.key === 'enrollment_confirmed',
    );
    expect(enrollment?.body).toContain('{{course}}');

    const updated = await request(app.getHttpServer())
      .patch('/api/v1/admin/notifications/templates/enrollment_confirmed')
      .set(auth(admin))
      .send({ body: 'سلام {{name}}! دورهٔ {{course}} فعال شد.' })
      .expect(200);
    expect(updated.body.body).toBe('سلام {{name}}! دورهٔ {{course}} فعال شد.');

    await request(app.getHttpServer())
      .patch('/api/v1/admin/notifications/templates/does-not-exist')
      .set(auth(admin))
      .send({ body: 'x' })
      .expect(404);
    await request(app.getHttpServer())
      .patch('/api/v1/admin/notifications/templates/enrollment_confirmed')
      .set(auth(admin))
      .send({ body: '' })
      .expect(400);

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'notification.template_updated' },
    });
    expect(audit).toBeTruthy();
  });

  it('sends an enrollment confirmation SMS when a student enrolls in a free course', async () => {
    const course = await createCourse('free-notify', 'ریاضی پایه', 0);
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set(auth(student))
      .send({ courseId: course.id })
      .expect(201);

    expect(sms.sent).toHaveLength(1);
    expect(sms.sent[0].phone).toBe(studentPhone);
    expect(sms.sent[0].message).toContain('ریاضی پایه');
    expect(sms.sent[0].message).toContain('سارا دانشجو');

    const row = await prisma.notification.findFirstOrThrow({
      where: { templateKey: 'enrollment_confirmed' },
    });
    expect(row.status).toBe('SENT');
    expect(row.attempts).toBe(1);
    expect(row.sentAt).toBeTruthy();
    expect(row.providerMessageId).toBe('fake-sms-1');

    // The admin list masks the recipient while keeping the delivery record.
    const list = await request(app.getHttpServer())
      .get('/api/v1/admin/notifications')
      .set(auth(admin))
      .expect(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].recipient).toContain('***');
    expect(list.body.items[0].recipient).not.toBe(studentPhone);
    expect(list.body.items[0].status).toBe('SENT');
  });

  it('sends payment success SMS + receipt email after a verified payment', async () => {
    await prisma.user.update({
      where: { id: student.userId },
      data: { email: 'buyer@example.com' },
    });
    const course = await createCourse('paid-notify', 'فیزیک کنکور', 500_000);

    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [course.id] })
      .expect(201);
    const pay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .expect(200);
    const callback = await request(app.getHttpServer())
      .get('/api/v1/payments/callback/mock')
      .query({ Authority: pay.body.authority, Status: 'OK' })
      .expect(302);
    expect(callback.headers.location).toContain('status=success');

    const smsTemplates = sms.sent.map((s) => s.message);
    expect(smsTemplates.some((m) => m.includes(order.body.orderNumber))).toBe(true);
    expect(smsTemplates.some((m) => m.includes('فیزیک کنکور'))).toBe(true);
    expect(sms.sent.some((s) => s.message.includes('۵۰۰'))).toBe(true);

    expect(email.sent).toHaveLength(1);
    expect(email.sent[0].to).toBe('buyer@example.com');
    expect(email.sent[0].subject).toContain(order.body.orderNumber);
    expect(email.sent[0].text).toContain('۵۰۰');

    const rows = await prisma.notification.findMany();
    const byTemplate = new Map(rows.map((row) => [row.templateKey, row]));
    expect(byTemplate.get('payment_success')?.status).toBe('SENT');
    expect(byTemplate.get('payment_receipt')?.status).toBe('SENT');
    expect(byTemplate.get('enrollment_confirmed')?.status).toBe('SENT');
  });

  it('records failed deliveries, sanitizes errors, and supports admin retry/resend', async () => {
    const course = await createCourse('retry-notify', 'شیمی', 0);
    sms.failNext = 1;
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set(auth(student))
      .send({ courseId: course.id })
      .expect(201);

    const failed = await prisma.notification.findFirstOrThrow({
      where: { templateKey: 'enrollment_confirmed' },
    });
    expect(failed.status).toBe('RETRYING');
    expect(failed.attempts).toBe(1);
    expect(failed.lastError).toContain('fake_failure');
    expect(failed.sentAt).toBeNull();

    const retried = await request(app.getHttpServer())
      .post(`/api/v1/admin/notifications/${failed.id}/retry`)
      .set(auth(admin))
      .expect(200);
    expect(retried.body.status).toBe('SENT');
    expect(retried.body.attempts).toBe(2);
    expect(retried.body.sentAt).toBeTruthy();

    await request(app.getHttpServer())
      .post(`/api/v1/admin/notifications/${failed.id}/retry`)
      .set(auth(admin))
      .expect(400);

    const resent = await request(app.getHttpServer())
      .post(`/api/v1/admin/notifications/${failed.id}/resend`)
      .set(auth(admin))
      .expect(200);
    expect(resent.body.status).toBe('SENT');
    expect(resent.body.attempts).toBe(1);
    expect(sms.sent).toHaveLength(2);

    const actions = await prisma.auditLog.findMany({
      where: { action: { in: ['notification.retried', 'notification.resent'] } },
    });
    expect(actions.map((a) => a.action).sort()).toEqual([
      'notification.resent',
      'notification.retried',
    ]);
  });

  it('marks a notification FAILED after max attempts and still allows resend', async () => {
    const course = await createCourse('failed-notify', 'زیست', 0);
    sms.failNext = 10;
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set(auth(student))
      .send({ courseId: course.id })
      .expect(201);

    const row = await prisma.notification.findFirstOrThrow({
      where: { templateKey: 'enrollment_confirmed' },
    });
    expect(row.status).toBe('RETRYING');
    expect(row.attempts).toBe(1);

    // Attempt 2 -> RETRYING, attempt 3 (max) -> FAILED.
    await request(app.getHttpServer())
      .post(`/api/v1/admin/notifications/${row.id}/retry`)
      .set(auth(admin))
      .expect(200);
    const third = await request(app.getHttpServer())
      .post(`/api/v1/admin/notifications/${row.id}/retry`)
      .set(auth(admin))
      .expect(200);
    expect(third.body.status).toBe('FAILED');
    expect(third.body.attempts).toBe(3);
    expect(third.body.lastError).toBeTruthy();

    sms.failNext = 0;
    const resent = await request(app.getHttpServer())
      .post(`/api/v1/admin/notifications/${row.id}/resend`)
      .set(auth(admin))
      .expect(200);
    expect(resent.body.status).toBe('SENT');
    expect(resent.body.attempts).toBe(1);
  });

  it('sends admin test notifications and validates recipients', async () => {
    const smsTest = await request(app.getHttpServer())
      .post('/api/v1/admin/notifications/test')
      .set(auth(admin))
      .send({ channel: 'SMS', recipient: '09123456789' })
      .expect(200);
    expect(smsTest.body.status).toBe('SENT');
    expect(sms.sent[sms.sent.length - 1].phone).toBe('989123456789');
    expect(sms.sent[sms.sent.length - 1].message).toContain('پیام آزمایشی');

    await request(app.getHttpServer())
      .post('/api/v1/admin/notifications/test')
      .set(auth(admin))
      .send({ channel: 'SMS', recipient: 'not-a-phone' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/admin/notifications/test')
      .set(auth(admin))
      .send({ channel: 'EMAIL', recipient: 'not-an-email' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/admin/notifications/test')
      .set(auth(admin))
      .send({ channel: 'EMAIL', recipient: 'a@example.com', templateKey: 'missing' })
      .expect(404);

    const emailTest = await request(app.getHttpServer())
      .post('/api/v1/admin/notifications/test')
      .set(auth(admin))
      .send({
        channel: 'EMAIL',
        recipient: 'Ali@Example.com',
        templateKey: 'welcome',
        vars: { name: 'علی' },
      })
      .expect(200);
    expect(emailTest.body.status).toBe('SENT');
    const lastEmail = email.sent[email.sent.length - 1];
    expect(lastEmail.to).toBe('ali@example.com');
    expect(lastEmail.subject).toBe('به رَدِ راه خوش آمدید');
    expect(lastEmail.text).toContain('علی');
  });

  it('sends a security alert when a student changes their email', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/auth/me')
      .set(auth(student))
      .send({ email: 'changed@example.com' })
      .expect(200);

    expect(sms.sent).toHaveLength(1);
    expect(sms.sent[0].message).toContain('ایمیل حساب شما تغییر کرد');
    const row = await prisma.notification.findFirstOrThrow({
      where: { templateKey: 'security_alert' },
    });
    expect(row.status).toBe('SENT');
  });
});
