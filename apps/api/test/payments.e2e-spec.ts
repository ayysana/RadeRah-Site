import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OTP_SENDER } from '../src/auth/otp-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  PAYMENT_GATEWAY_CLIENT,
} from '../src/payments/gateways/payment-gateway.js';
import { MockGateway } from '../src/payments/gateways/mock.gateway.js';
import { DisabledGateway } from '../src/payments/gateways/gateway.factory.js';
import {
  createStaffAndLogin,
  loginStudent,
  ORIGIN,
  OtpCaptor,
  type AuthSession,
} from './helpers.js';

async function wipe(prisma: PrismaService) {
  await prisma.supportRequest.deleteMany({});
  await prisma.notificationLog.deleteMany({});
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
  await prisma.lesson.deleteMany({});
  await prisma.courseSection.deleteMany({});
  await prisma.course.deleteMany({});
  await prisma.category.deleteMany({});
  await prisma.instructor.deleteMany({});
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

async function createCourse(
  prisma: PrismaService,
  overrides: { slug: string; title: string; price: number },
) {
  return prisma.course.create({
    data: {
      slug: overrides.slug,
      title: overrides.title,
      description: 'دوره آزمایشی پرداخت',
      field: 'EXP',
      price: overrides.price,
      status: 'PUBLISHED',
    },
  });
}

describe('Payments & orders (e2e, real database)', () => {
  let app: INestApplication;
  let disabledApp: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let gateway: MockGateway;
  let admin: AuthSession;
  let editor: AuthSession;
  let student: AuthSession;
  let otherStudent: AuthSession;
  let paidCourseId: string;
  let freeCourseId: string;

  beforeAll(async () => {
    captor = new OtpCaptor();
    gateway = new MockGateway();
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OTP_SENDER)
      .useValue(captor)
      .overrideProvider(PAYMENT_GATEWAY_CLIENT)
      .useValue(gateway)
      .compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    // A second app with no gateway client, to prove the gateway stays off
    // and answers 503 instead of faking a successful payment.
    const disabledFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OTP_SENDER)
      .useValue(captor)
      .overrideProvider(PAYMENT_GATEWAY_CLIENT)
      .useValue(new DisabledGateway())
      .compile();
    disabledApp = disabledFixture.createNestApplication();
    configureApp(disabledApp);
    await disabledApp.init();
  });

  afterAll(async () => {
    await wipe(prisma);
    await disabledApp.close();
    await app.close();
  });

  beforeEach(async () => {
    await wipe(prisma);
    captor.delivered.length = 0;
    gateway.failNextVerify = false;
    admin = await createStaffAndLogin(app, prisma, 'ADMIN', 'pay-admin');
    editor = await createStaffAndLogin(app, prisma, 'EDITOR', 'pay-editor');
    const phone1 = `989${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    const phone2 = `989${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    student = await loginStudent(app, captor, phone1, 'دانشجوی خریدار');
    otherStudent = await loginStudent(app, captor, phone2, 'دانشجوی دیگر');
    paidCourseId = (
      await createCourse(prisma, {
        slug: 'paid-course',
        title: 'دورهٔ پرداختی',
        price: 500_000,
      })
    ).id;
    freeCourseId = (
      await createCourse(prisma, {
        slug: 'free-course',
        title: 'دورهٔ رایگان',
        price: 0,
      })
    ).id;
  });

  it('reports gateway status without exposing secrets', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/payments/status')
      .expect(200);
    expect(res.body).toEqual({ enabled: true, gateway: 'mock', currency: 'IRT' });
  });

  it('creates an order, replays idempotently, and rejects duplicate enrollment', async () => {
    const first = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .set('Idempotency-Key', 'order-key-1')
      .send({ courseIds: [paidCourseId] })
      .expect(201);
    expect(first.body.status).toBe('PENDING');
    expect(first.body.total).toBe(500_000);
    expect(first.body.items).toHaveLength(1);

    const replay = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .set('Idempotency-Key', 'order-key-1')
      .send({ courseIds: [paidCourseId] })
      .expect(201);
    expect(replay.body.id).toBe(first.body.id);

    // Another student cannot reuse the same key.
    await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(otherStudent))
      .set('Idempotency-Key', 'order-key-1')
      .send({ courseIds: [paidCourseId] })
      .expect(409);

    // Enroll the student, then a new order must be refused.
    await prisma.enrollment.create({
      data: { userId: student.userId, courseId: paidCourseId, source: 'FREE' },
    });
    await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [paidCourseId] })
      .expect(409);
  });

  it('completes a paid order through the gateway callback and grants access', async () => {
    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [paidCourseId] })
      .expect(201);

    const pay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .set('Idempotency-Key', 'pay-key-1')
      .expect(200);
    expect(pay.body.redirectUrl).toContain('/payments/callback/mock');
    expect(pay.body.amount).toBe(500_000);

    const payReplay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .set('Idempotency-Key', 'pay-key-1')
      .expect(200);
    expect(payReplay.body.paymentId).toBe(pay.body.paymentId);

    const callback = await request(app.getHttpServer())
      .get('/api/v1/payments/callback/mock')
      .query({ Authority: pay.body.authority, Status: 'OK' })
      .expect(302);
    expect(callback.headers.location).toContain('status=success');
    expect(callback.headers.location).toContain(order.body.orderNumber);

    const paidOrder = await request(app.getHttpServer())
      .get(`/api/v1/orders/${order.body.id}`)
      .set('Cookie', student.sessionCookie)
      .expect(200);
    expect(paidOrder.body.status).toBe('PAID');
    expect(paidOrder.body.paidAt).toBeTruthy();
    expect(paidOrder.body.invoice).toBeTruthy();
    expect(paidOrder.body.payments[0].status).toBe('VERIFIED');
    expect(paidOrder.body.payments[0].refId).toBe(`MOCKREF-${order.body.orderNumber}`);

    const enrollments = await request(app.getHttpServer())
      .get('/api/v1/enrollments/me')
      .set('Cookie', student.sessionCookie)
      .expect(200);
    expect(enrollments.body).toHaveLength(1);
    expect(enrollments.body[0].courseId).toBe(paidCourseId);
    expect(enrollments.body[0].source).toBe('PURCHASE');

    const invoice = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${order.body.id}`)
      .set('Cookie', student.sessionCookie)
      .expect(200);
    expect(invoice.body.invoiceNumber).toBe(`INV-${order.body.orderNumber}`);
    expect(invoice.body.snapshot.total).toBe(500_000);

    // Replaying the callback is idempotent: still exactly one enrollment/invoice.
    const duplicate = await request(app.getHttpServer())
      .get('/api/v1/payments/callback/mock')
      .query({ Authority: pay.body.authority, Status: 'OK' })
      .expect(302);
    expect(duplicate.headers.location).toContain('status=success');
    expect(await prisma.enrollment.count()).toBe(1);
    expect(await prisma.invoice.count()).toBe(1);
    expect(await prisma.payment.count({ where: { status: 'VERIFIED' } })).toBe(1);
  });

  it('verifies exactly once when two callbacks for the same payment arrive concurrently', async () => {
    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [paidCourseId] })
      .expect(201);
    const pay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .set('Idempotency-Key', 'pay-key-race')
      .expect(200);

    // Gateways retry callbacks and the browser redirect can overlap with the
    // server-to-server notification: both must be safe at the same time.
    const [first, second] = await Promise.all([
      request(app.getHttpServer())
        .get('/api/v1/payments/callback/mock')
        .query({ Authority: pay.body.authority, Status: 'OK' }),
      request(app.getHttpServer())
        .get('/api/v1/payments/callback/mock')
        .query({ Authority: pay.body.authority, Status: 'OK' }),
    ]);
    expect(first.status).toBe(302);
    expect(second.status).toBe(302);
    expect(first.headers.location).toContain('status=success');
    expect(second.headers.location).toContain('status=success');

    // Exactly one grant, one invoice and one verification audit entry.
    const payments = await prisma.payment.findMany();
    expect(payments).toHaveLength(1);
    expect(payments[0].status).toBe('VERIFIED');
    expect(await prisma.enrollment.count()).toBe(1);
    expect(await prisma.invoice.count()).toBe(1);
    expect(
      await prisma.auditLog.count({ where: { action: 'payment.verified' } }),
    ).toBe(1);
  });

  it('flags a second verified payment on an already-paid order for refund instead of granting twice', async () => {
    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [paidCourseId] })
      .expect(201);
    const first = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .set('Idempotency-Key', 'dup-attempt-1')
      .expect(200);
    // A second checkout window creates a second, independent attempt.
    const second = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .set('Idempotency-Key', 'dup-attempt-2')
      .expect(200);
    expect(second.body.paymentId).not.toBe(first.body.paymentId);

    await request(app.getHttpServer())
      .get('/api/v1/payments/callback/mock')
      .query({ Authority: first.body.authority, Status: 'OK' })
      .expect(302);

    // The customer also completed the second attempt: real money was taken.
    const duplicate = await request(app.getHttpServer())
      .get('/api/v1/payments/callback/mock')
      .query({ Authority: second.body.authority, Status: 'OK' })
      .expect(302);
    expect(duplicate.headers.location).toContain('status=failed');
    expect(duplicate.headers.location).toContain('reason=duplicate_payment');

    // The transaction is recorded as VERIFIED (never silently canceled)…
    const duplicateRow = await prisma.payment.findUniqueOrThrow({
      where: { id: second.body.paymentId },
    });
    expect(duplicateRow.status).toBe('VERIFIED');
    expect(duplicateRow.errorCode).toBe('order_not_payable_needs_refund');
    // …flagged for an administrator…
    expect(
      await prisma.auditLog.count({
        where: { action: 'payment.duplicate_needs_refund' },
      }),
    ).toBe(1);
    // …and grants nothing twice.
    expect(await prisma.enrollment.count()).toBe(1);
    expect(await prisma.invoice.count()).toBe(1);

    // An administrator can refund the duplicate like any verified payment.
    const refund = await request(app.getHttpServer())
      .post(`/api/v1/admin/payments/${second.body.paymentId}/refund`)
      .set(auth(admin))
      .send({ reason: 'پرداخت تکراری' })
      .expect(200);
    expect(refund.body.status).toBe('REFUNDED');
  });

  it('marks the order failed when verification fails and when the user cancels', async () => {
    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [paidCourseId] })
      .expect(201);
    const pay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .expect(200);

    gateway.failNextVerify = true;
    const failed = await request(app.getHttpServer())
      .get('/api/v1/payments/callback/mock')
      .query({ Authority: pay.body.authority, Status: 'OK' })
      .expect(302);
    expect(failed.headers.location).toContain('status=failed');
    expect(failed.headers.location).toContain('verify_failed');

    const failedOrder = await request(app.getHttpServer())
      .get(`/api/v1/orders/${order.body.id}`)
      .set('Cookie', student.sessionCookie)
      .expect(200);
    expect(failedOrder.body.status).toBe('FAILED');
    expect(failedOrder.body.payments[0].status).toBe('FAILED');
    expect(await prisma.enrollment.count()).toBe(0);

    // A failed order can be retried with a fresh payment attempt.
    const retry = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .expect(200);
    const canceled = await request(app.getHttpServer())
      .get('/api/v1/payments/callback/mock')
      .query({ Authority: retry.body.authority, Status: 'CANCEL' })
      .expect(302);
    expect(canceled.headers.location).toContain('status=failed');
    expect(canceled.headers.location).toContain('canceled');
    expect(await prisma.payment.count({ where: { status: 'FAILED' } })).toBe(2);
  });

  it('completes a zero-total order immediately without the gateway', async () => {
    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [freeCourseId] })
      .expect(201);
    expect(order.body.status).toBe('PAID');
    expect(order.body.total).toBe(0);
    expect(order.body.invoice).toBeTruthy();
    const enrollment = await prisma.enrollment.findUnique({
      where: {
        userId_courseId: { userId: student.userId, courseId: freeCourseId },
      },
    });
    expect(enrollment?.status).toBe('ACTIVE');
  });

  it('cancels a pending order and blocks further payment', async () => {
    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [paidCourseId] })
      .expect(201);
    const canceled = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/cancel`)
      .set(auth(student))
      .expect(200);
    expect(canceled.body.status).toBe('CANCELED');
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .expect(400);
  });

  it('hides orders from other students', async () => {
    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [paidCourseId] })
      .expect(201);
    await request(app.getHttpServer())
      .get(`/api/v1/orders/${order.body.id}`)
      .set('Cookie', otherStudent.sessionCookie)
      .expect(404);
  });

  it('lets an admin refund a verified payment and revoke course access', async () => {
    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [paidCourseId] })
      .expect(201);
    const pay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/payments/callback/mock')
      .query({ Authority: pay.body.authority, Status: 'OK' })
      .expect(302);

    const refund = await request(app.getHttpServer())
      .post(`/api/v1/admin/payments/${pay.body.paymentId}/refund`)
      .set(auth(admin))
      .send({ reason: 'درخواست دانشجو', revokeAccess: true })
      .expect(200);
    expect(refund.body.status).toBe('REFUNDED');
    expect(refund.body.refunds).toHaveLength(1);
    expect(refund.body.refunds[0].amount).toBe(500_000);

    const refundedOrder = await request(app.getHttpServer())
      .get(`/api/v1/admin/orders/${order.body.id}`)
      .set('Cookie', admin.sessionCookie)
      .expect(200);
    expect(refundedOrder.body.status).toBe('REFUNDED');

    const enrollment = await prisma.enrollment.findUnique({
      where: {
        userId_courseId: { userId: student.userId, courseId: paidCourseId },
      },
    });
    expect(enrollment?.status).toBe('REVOKED');

    // Refunding twice is refused.
    await request(app.getHttpServer())
      .post(`/api/v1/admin/payments/${pay.body.paymentId}/refund`)
      .set(auth(admin))
      .send({})
      .expect(400);
  });

  it('enforces RBAC on admin payment endpoints and returns real reports', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/orders')
      .set('Cookie', student.sessionCookie)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/admin/payments')
      .set('Cookie', editor.sessionCookie)
      .expect(403);

    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [paidCourseId] })
      .expect(201);
    const pay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/payments/callback/mock')
      .query({ Authority: pay.body.authority, Status: 'OK' })
      .expect(302);

    const orders = await request(app.getHttpServer())
      .get('/api/v1/admin/orders')
      .set('Cookie', admin.sessionCookie)
      .expect(200);
    expect(orders.body.total).toBe(1);
    expect(orders.body.items[0].user.phone).toBeTruthy();

    const payments = await request(app.getHttpServer())
      .get('/api/v1/admin/payments')
      .set('Cookie', admin.sessionCookie)
      .expect(200);
    expect(payments.body.total).toBe(1);
    expect(payments.body.items[0].status).toBe('VERIFIED');

    const reports = await request(app.getHttpServer())
      .get('/api/v1/admin/payments/reports')
      .set('Cookie', admin.sessionCookie)
      .expect(200);
    expect(reports.body.totals.paidAmount).toBe(500_000);
    expect(reports.body.totals.paidCount).toBe(1);
    expect(reports.body.byGateway[0]).toMatchObject({
      gateway: 'mock',
      amount: 500_000,
      count: 1,
    });
    expect(reports.body.daily.length).toBeGreaterThanOrEqual(1);
  });

  it('answers 503 when the payment gateway is disabled', async () => {
    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [paidCourseId] })
      .expect(201);

    const status = await request(disabledApp.getHttpServer())
      .get('/api/v1/payments/status')
      .expect(200);
    expect(status.body.enabled).toBe(false);

    const pay = await request(disabledApp.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .expect(503);
    expect(pay.body.message).toContain('درگاه پرداخت');
  });
});
