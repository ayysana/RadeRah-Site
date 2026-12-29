import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OTP_SENDER } from '../src/auth/otp-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { PAYMENT_GATEWAY_CLIENT } from '../src/payments/gateways/payment-gateway.js';
import { MockGateway } from '../src/payments/gateways/mock.gateway.js';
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
  await prisma.consultationBooking.deleteMany({});
  await prisma.consultationSlot.deleteMany({});
  await prisma.consultant.deleteMany({});
  await prisma.seminarRegistration.deleteMany({});
  await prisma.seminar.deleteMany({});
  await prisma.discountCode.deleteMany({});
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

function payViaGateway(app: INestApplication, authority: string) {
  return request(app.getHttpServer())
    .get(`/api/v1/payments/callback/mock?Authority=${encodeURIComponent(authority)}&Status=OK`)
    .set('Origin', ORIGIN);
}

describe('Consultations & seminars (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let gateway: MockGateway;
  let admin: AuthSession;
  let studentA: AuthSession;
  let studentB: AuthSession;

  beforeAll(async () => {
    captor = new OtpCaptor();
    gateway = new MockGateway();
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OTP_SENDER)
      .useValue(captor)
      .overrideProvider(PAYMENT_GATEWAY_CLIENT)
      .useValue(gateway)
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
    admin = await createStaffAndLogin(app, prisma, 'ADMIN');
    studentA = await loginStudent(app, captor, '989120000001', 'دانش‌آموز یک');
    studentB = await loginStudent(app, captor, '989120000002', 'دانش‌آموز دو');
  });

  /* ------------------------- consultation booking ------------------------- */

  it('books a free consultation slot instantly (no payment needed)', async () => {
    const consultant = await request(app.getHttpServer())
      .post('/api/v1/admin/consultants')
      .set(auth(admin))
      .send({
        name: 'دکتر تستی',
        field: 'EXP',
        price: 0,
        rank: 'رتبهٔ ۱',
        bio: 'مشاور آزمایشی',
      })
      .expect(201);
    const startsAt = new Date(Date.now() + 3 * 86_400_000);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/consultants/${consultant.body.id}/slots`)
      .set(auth(admin))
      .send({ slots: [{ startsAt: startsAt.toISOString(), capacity: 1, price: 0 }] })
      .expect(201);

    const slots = await request(app.getHttpServer())
      .get(`/api/v1/consultations/consultants/${consultant.body.id}/slots`)
      .expect(200);
    expect(slots.body.items).toHaveLength(1);
    expect(slots.body.items[0].remaining).toBe(1);
    const slotId = slots.body.items[0].id;

    const booking = await request(app.getHttpServer())
      .post('/api/v1/consultations/bookings')
      .set(auth(studentA))
      .send({ slotId, grade: 'دوازدهم', note: 'سلام' })
      .expect(200);
    expect(booking.body.booking.status).toBe('CONFIRMED');
    expect(booking.body.order.status).toBe('PAID');
    expect(booking.body.order.total).toBe(0);

    // Free bookings still get an invoice snapshot.
    const invoice = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${booking.body.order.id}`)
      .set(auth(studentA))
      .expect(200);
    expect(invoice.body.invoiceNumber).toContain('INV-');

    // The seat is gone: capacity 1, one confirmed booking.
    const second = await request(app.getHttpServer())
      .post('/api/v1/consultations/bookings')
      .set(auth(studentB))
      .send({ slotId })
      .expect(409);
    expect(second.body.message).toContain('ظرفیت');

    // Duplicate booking by the same student is rejected too.
    await request(app.getHttpServer())
      .post('/api/v1/consultations/bookings')
      .set(auth(studentA))
      .send({ slotId })
      .expect(409);
  });

  it('confirms a paid consultation after the gateway callback and frees the seat on cancel', async () => {
    const consultant = await request(app.getHttpServer())
      .post('/api/v1/admin/consultants')
      .set(auth(admin))
      .send({ name: 'دکتر تستی پولی', field: 'MATH', price: 400_000 })
      .expect(201);
    const startsAt = new Date(Date.now() + 3 * 86_400_000);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/consultants/${consultant.body.id}/slots`)
      .set(auth(admin))
      .send({ slots: [{ startsAt: startsAt.toISOString(), capacity: 1 }] })
      .expect(201);
    const slots = await request(app.getHttpServer())
      .get(`/api/v1/consultations/consultants/${consultant.body.id}/slots`)
      .expect(200);
    const slotId = slots.body.items[0].id;
    expect(slots.body.items[0].price).toBe(400_000);

    const booking = await request(app.getHttpServer())
      .post('/api/v1/consultations/bookings')
      .set(auth(studentA))
      .send({ slotId, grade: 'یازدهم' })
      .expect(200);
    expect(booking.body.booking.status).toBe('PENDING');
    expect(booking.body.order.status).toBe('PENDING');
    expect(booking.body.order.total).toBe(400_000);

    // The unpaid seat already consumes capacity.
    await request(app.getHttpServer())
      .post('/api/v1/consultations/bookings')
      .set(auth(studentB))
      .send({ slotId })
      .expect(409);

    const pay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${booking.body.order.id}/pay`)
      .set(auth(studentA))
      .expect(200);
    await payViaGateway(app, pay.body.authority).expect(302);

    const mine = await request(app.getHttpServer())
      .get('/api/v1/consultations/bookings/mine')
      .set(auth(studentA))
      .expect(200);
    expect(mine.body.items).toHaveLength(1);
    expect(mine.body.items[0].status).toBe('CONFIRMED');
    expect(mine.body.items[0].slot.consultant.name).toBe('دکتر تستی پولی');

    // Cancel before the session: seat is released, order untouched (paid).
    await request(app.getHttpServer())
      .post(`/api/v1/consultations/bookings/${booking.body.booking.id}/cancel`)
      .set(auth(studentA))
      .expect(200);
    const freed = await request(app.getHttpServer())
      .get(`/api/v1/consultations/consultants/${consultant.body.id}/slots`)
      .expect(200);
    expect(freed.body.items[0].remaining).toBe(1);

    // The other student can now take the seat.
    await request(app.getHttpServer())
      .post('/api/v1/consultations/bookings')
      .set(auth(studentB))
      .send({ slotId })
      .expect(200);
  });

  it('cancels a pending booking together with its unpaid order (frees seat + usage)', async () => {
    const consultant = await request(app.getHttpServer())
      .post('/api/v1/admin/consultants')
      .set(auth(admin))
      .send({ name: 'دکتر لغو', field: 'HUM', price: 300_000 })
      .expect(201);
    const startsAt = new Date(Date.now() + 4 * 86_400_000);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/consultants/${consultant.body.id}/slots`)
      .set(auth(admin))
      .send({ slots: [{ startsAt: startsAt.toISOString(), capacity: 1 }] })
      .expect(201);
    const slots = await request(app.getHttpServer())
      .get(`/api/v1/consultations/consultants/${consultant.body.id}/slots`)
      .expect(200);
    const slotId = slots.body.items[0].id;

    const booking = await request(app.getHttpServer())
      .post('/api/v1/consultations/bookings')
      .set(auth(studentA))
      .send({ slotId })
      .expect(200);
    expect(booking.body.booking.status).toBe('PENDING');

    await request(app.getHttpServer())
      .post(`/api/v1/consultations/bookings/${booking.body.booking.id}/cancel`)
      .set(auth(studentA))
      .expect(200);

    const order = await request(app.getHttpServer())
      .get(`/api/v1/orders/${booking.body.order.id}`)
      .set(auth(studentA))
      .expect(200);
    expect(['CANCELED', 'FAILED']).toContain(order.body.status);

    const freed = await request(app.getHttpServer())
      .get(`/api/v1/consultations/consultants/${consultant.body.id}/slots`)
      .expect(200);
    expect(freed.body.items[0].remaining).toBe(1);
  });

  it('cancels pending bookings and their orders when an admin closes a slot', async () => {
    const consultant = await request(app.getHttpServer())
      .post('/api/v1/admin/consultants')
      .set(auth(admin))
      .send({ name: 'دکتر بسته', field: 'EXP', price: 200_000 })
      .expect(201);
    const startsAt = new Date(Date.now() + 5 * 86_400_000);
    const created = await request(app.getHttpServer())
      .post(`/api/v1/admin/consultants/${consultant.body.id}/slots`)
      .set(auth(admin))
      .send({ slots: [{ startsAt: startsAt.toISOString(), capacity: 2 }] })
      .expect(201);
    const slots = await request(app.getHttpServer())
      .get(`/api/v1/consultations/consultants/${consultant.body.id}/slots`)
      .expect(200);
    const slotId = slots.body.items[0].id;

    const booking = await request(app.getHttpServer())
      .post('/api/v1/consultations/bookings')
      .set(auth(studentA))
      .send({ slotId })
      .expect(200);

    const slotRow = await prisma.consultationSlot.findFirstOrThrow({
      where: { consultantId: consultant.body.id },
    });
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/consultation-slots/${slotRow.id}`)
      .set(auth(admin))
      .send({ status: 'CANCELLED' })
      .expect(200);

    const row = await prisma.consultationBooking.findUniqueOrThrow({
      where: { id: booking.body.booking.id },
    });
    expect(row.status).toBe('CANCELED');
  });

  it('admin transitions a confirmed booking to COMPLETED', async () => {
    const consultant = await request(app.getHttpServer())
      .post('/api/v1/admin/consultants')
      .set(auth(admin))
      .send({ name: 'دکتر برگزارشده', field: 'EXP', price: 0 })
      .expect(201);
    const startsAt = new Date(Date.now() + 3 * 86_400_000);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/consultants/${consultant.body.id}/slots`)
      .set(auth(admin))
      .send({ slots: [{ startsAt: startsAt.toISOString(), capacity: 1, price: 0 }] })
      .expect(201);
    const slots = await request(app.getHttpServer())
      .get(`/api/v1/consultations/consultants/${consultant.body.id}/slots`)
      .expect(200);
    const booking = await request(app.getHttpServer())
      .post('/api/v1/consultations/bookings')
      .set(auth(studentA))
      .send({ slotId: slots.body.items[0].id })
      .expect(200);
    expect(booking.body.booking.status).toBe('CONFIRMED');

    const list = await request(app.getHttpServer())
      .get('/api/v1/admin/consultations/bookings?status=CONFIRMED')
      .set(auth(admin))
      .expect(200);
    expect(list.body.total).toBe(1);

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/consultations/bookings/${booking.body.booking.id}`)
      .set(auth(admin))
      .send({ status: 'COMPLETED' })
      .expect(200);
    // Illegal transition after completion.
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/consultations/bookings/${booking.body.booking.id}`)
      .set(auth(admin))
      .send({ status: 'CANCELED' })
      .expect(409);
  });

  /* --------------------------- seminar registration --------------------------- */

  it('registers for a free seminar instantly and blocks duplicates', async () => {
    const startsAt = new Date(Date.now() + 2 * 86_400_000);
    const seminar = await request(app.getHttpServer())
      .post('/api/v1/admin/seminars')
      .set(auth(admin))
      .send({
        title: 'سمینار رایگان تست',
        slug: 'free-seminar',
        field: 'EXP',
        teacherName: 'مدرس آزمایشی',
        startsAt: startsAt.toISOString(),
        durationMinutes: 90,
        capacity: 2,
        price: 0,
        status: 'PUBLISHED',
      })
      .expect(201);

    const detail = await request(app.getHttpServer())
      .get('/api/v1/seminars/free-seminar')
      .expect(200);
    expect(detail.body.remaining).toBe(2);

    const registration = await request(app.getHttpServer())
      .post(`/api/v1/seminars/${seminar.body.id}/register`)
      .set(auth(studentA))
      .expect(200);
    expect(registration.body.registration.status).toBe('CONFIRMED');
    expect(registration.body.order.status).toBe('PAID');

    // Duplicate registration is rejected.
    await request(app.getHttpServer())
      .post(`/api/v1/seminars/${seminar.body.id}/register`)
      .set(auth(studentA))
      .expect(409);

    // Capacity 2: second student still fits.
    await request(app.getHttpServer())
      .post(`/api/v1/seminars/${seminar.body.id}/register`)
      .set(auth(studentB))
      .expect(200);

    // Third would exceed capacity — but needs a third student.
    const studentC = await loginStudent(app, captor, '989120000003', 'دانش‌آموز سه');
    const full = await request(app.getHttpServer())
      .post(`/api/v1/seminars/${seminar.body.id}/register`)
      .set(auth(studentC))
      .expect(409);
    expect(full.body.message).toContain('ظرفیت');

    const mine = await request(app.getHttpServer())
      .get('/api/v1/seminars/mine/registrations')
      .set(auth(studentA))
      .expect(200);
    expect(mine.body.items).toHaveLength(1);
    expect(mine.body.items[0].seminar.slug).toBe('free-seminar');
  });

  it('confirms a paid seminar registration through the gateway callback', async () => {
    const startsAt = new Date(Date.now() + 2 * 86_400_000);
    const seminar = await request(app.getHttpServer())
      .post('/api/v1/admin/seminars')
      .set(auth(admin))
      .send({
        title: 'سمینار پولی تست',
        slug: 'paid-seminar',
        field: 'MATH',
        teacherName: 'مدرس آزمایشی',
        startsAt: startsAt.toISOString(),
        durationMinutes: 90,
        capacity: 3,
        price: 45_000,
        status: 'PUBLISHED',
      })
      .expect(201);

    const registration = await request(app.getHttpServer())
      .post(`/api/v1/seminars/${seminar.body.id}/register`)
      .set(auth(studentA))
      .expect(200);
    expect(registration.body.registration.status).toBe('PENDING');
    expect(registration.body.order.total).toBe(45_000);

    const pay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${registration.body.order.id}/pay`)
      .set(auth(studentA))
      .expect(200);
    const callback = await payViaGateway(app, pay.body.authority);
    expect(callback.headers.location).toContain('status=success');

    const detail = await request(app.getHttpServer())
      .get('/api/v1/seminars/paid-seminar')
      .set(auth(studentA))
      .expect(200);
    expect(detail.body.myRegistration.status).toBe('CONFIRMED');
    expect(detail.body.remaining).toBe(2);

    // Cancel a paid confirmed registration frees the seat.
    await request(app.getHttpServer())
      .post(`/api/v1/seminars/registrations/${registration.body.registration.id}/cancel`)
      .set(auth(studentA))
      .expect(200);
    const afterCancel = await request(app.getHttpServer())
      .get('/api/v1/seminars/paid-seminar')
      .expect(200);
    expect(afterCancel.body.remaining).toBe(3);
  });

  it('hides unpublished seminars and refuses registration on drafts', async () => {
    const startsAt = new Date(Date.now() + 2 * 86_400_000);
    const draft = await request(app.getHttpServer())
      .post('/api/v1/admin/seminars')
      .set(auth(admin))
      .send({
        title: 'سمینار پیش‌نویس',
        slug: 'draft-seminar',
        field: 'HUM',
        teacherName: 'مدرس آزمایشی',
        startsAt: startsAt.toISOString(),
        capacity: 10,
        price: 0,
      })
      .expect(201);
    expect(draft.body.status).toBe('DRAFT');

    await request(app.getHttpServer())
      .get('/api/v1/seminars/draft-seminar')
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/seminars/${draft.body.id}/register`)
      .set(auth(studentA))
      .expect(400);

    // Publish it through the admin endpoint.
    await request(app.getHttpServer())
      .post(`/api/v1/admin/seminars/${draft.body.id}/publish`)
      .set(auth(admin))
      .expect(201);
    await request(app.getHttpServer())
      .get('/api/v1/seminars/draft-seminar')
      .expect(200);
  });

  it('refunding a paid seminar payment revokes the registration when asked', async () => {
    const startsAt = new Date(Date.now() + 2 * 86_400_000);
    const seminar = await request(app.getHttpServer())
      .post('/api/v1/admin/seminars')
      .set(auth(admin))
      .send({
        title: 'سمینار بازگشت',
        slug: 'refund-seminar',
        field: 'EXP',
        teacherName: 'مدرس آزمایشی',
        startsAt: startsAt.toISOString(),
        capacity: 5,
        price: 60_000,
        status: 'PUBLISHED',
      })
      .expect(201);
    const registration = await request(app.getHttpServer())
      .post(`/api/v1/seminars/${seminar.body.id}/register`)
      .set(auth(studentA))
      .expect(200);
    const pay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${registration.body.order.id}/pay`)
      .set(auth(studentA))
      .expect(200);
    await payViaGateway(app, pay.body.authority);

    const payment = await prisma.payment.findFirstOrThrow({
      where: { orderId: registration.body.order.id, status: 'VERIFIED' },
    });
    await request(app.getHttpServer())
      .post(`/api/v1/admin/payments/${payment.id}/refund`)
      .set(auth(admin))
      .send({ reason: 'test', revokeAccess: true })
      .expect(200);

    const row = await prisma.seminarRegistration.findUniqueOrThrow({
      where: { id: registration.body.registration.id },
    });
    expect(row.status).toBe('CANCELED');
  });

  it('lists admin bookings and seminar registrations for staff', async () => {
    const startsAt = new Date(Date.now() + 6 * 86_400_000);
    const seminar = await request(app.getHttpServer())
      .post('/api/v1/admin/seminars')
      .set(auth(admin))
      .send({
        title: 'سمینار فهرست',
        slug: 'list-seminar',
        field: 'EXP',
        teacherName: 'مدرس آزمایشی',
        startsAt: startsAt.toISOString(),
        capacity: 10,
        price: 0,
        status: 'PUBLISHED',
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/seminars/${seminar.body.id}/register`)
      .set(auth(studentA))
      .expect(200);

    const registrations = await request(app.getHttpServer())
      .get(`/api/v1/admin/seminars/${seminar.body.id}/registrations`)
      .set(auth(admin))
      .expect(200);
    expect(registrations.body.total).toBe(1);
    expect(registrations.body.items[0].user.id).toBe(studentA.userId);

    // Mark attendance.
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/seminar-registrations/${registrations.body.items[0].id}`)
      .set(auth(admin))
      .send({ status: 'ATTENDED' })
      .expect(200);
  });

  it('requires a session for booking endpoints', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/consultations/bookings/mine')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/seminars/mine/registrations')
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/seminars/some-id/register')
      .expect(401);
    // Students cannot touch admin endpoints.
    await request(app.getHttpServer())
      .get('/api/v1/admin/consultants')
      .set(auth(studentA))
      .expect(403);
  });

  it('public consultant listing only shows active consultants with open slots', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/consultants')
      .set(auth(admin))
      .send({ name: 'مشاور فعال', field: 'EXP', price: 100_000 })
      .expect(201);
    const inactive = await request(app.getHttpServer())
      .post('/api/v1/admin/consultants')
      .set(auth(admin))
      .send({ name: 'مشاور غیرفعال', field: 'MATH', price: 100_000, isActive: false })
      .expect(201);
    expect(inactive.body.isActive).toBe(false);

    const list = await request(app.getHttpServer())
      .get('/api/v1/consultations/consultants')
      .expect(200);
    const names = list.body.items.map((c: { name: string }) => c.name);
    expect(names).toContain('مشاور فعال');
    expect(names).not.toContain('مشاور غیرفعال');
  });
});
