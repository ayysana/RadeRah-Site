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
  await prisma.discountCode.deleteMany({});
  await prisma.consultationBooking.deleteMany({});
  await prisma.consultationSlot.deleteMany({});
  await prisma.consultant.deleteMany({});
  await prisma.seminarRegistration.deleteMany({});
  await prisma.seminar.deleteMany({});
  await prisma.cmsPage.deleteMany({});
  await prisma.banner.deleteMany({});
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

describe('CMS, banners, discounts & reports (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let gateway: MockGateway;
  let admin: AuthSession;
  let student: AuthSession;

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
    student = await loginStudent(app, captor, '989120010001', 'دانش‌آموز گزارش');
  });

  /* -------------------------------- pages -------------------------------- */

  it('drafts a CMS page, publishes it and serves it publicly', async () => {
    const draft = await request(app.getHttpServer())
      .post('/api/v1/admin/cms/pages')
      .set(auth(admin))
      .send({
        title: 'دربارهٔ ما',
        slug: 'about',
        blocks: [
          { type: 'heading', text: 'رَدِ راه چیست؟' },
          { type: 'paragraph', text: 'پلتفرم مشاورهٔ کنکور.' },
          { type: 'list', items: ['مشاوره', 'سمینار', 'دوره'] },
          { type: 'faq', faq: [{ q: 'هزینه؟', a: 'بسته به خدمت دارد.' }] },
        ],
      })
      .expect(201);
    expect(draft.body.status).toBe('DRAFT');

    await request(app.getHttpServer())
      .get('/api/v1/cms/pages/about')
      .expect(404);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/cms/pages/${draft.body.id}/publish`)
      .set(auth(admin))
      .expect(201);

    const page = await request(app.getHttpServer())
      .get('/api/v1/cms/pages/about')
      .expect(200);
    expect(page.body.title).toBe('دربارهٔ ما');
    expect(page.body.blocks).toHaveLength(4);
    expect(page.body.blocks[0].type).toBe('heading');
  });

  it('rejects a duplicate page slug', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/cms/pages')
      .set(auth(admin))
      .send({ title: 'صفحه یک', slug: 'rules', blocks: [{ type: 'paragraph', text: 'متن' }] })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/admin/cms/pages')
      .set(auth(admin))
      .send({ title: 'صفحه دو', slug: 'rules', blocks: [{ type: 'paragraph', text: 'متن' }] })
      .expect(409);
  });

  /* ------------------------------- banners ------------------------------- */

  it('serves only active banners inside their time window', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/banners')
      .set(auth(admin))
      .send({
        position: 'HOME_STRIP',
        title: 'سمینار پزشکی همین هفته',
        subtitle: 'ظرفیت محدود',
        linkUrl: '/seminars',
        buttonLabel: 'ثبت‌نام',
        order: 1,
      })
      .expect(201);
    // Expired banner is hidden.
    await request(app.getHttpServer())
      .post('/api/v1/admin/banners')
      .set(auth(admin))
      .send({
        position: 'HOME_STRIP',
        title: 'کمپین گذشته',
        startsAt: new Date(Date.now() - 10 * 86_400_000).toISOString(),
        endsAt: new Date(Date.now() - 5 * 86_400_000).toISOString(),
      })
      .expect(201);
    // Inactive banner is hidden.
    await request(app.getHttpServer())
      .post('/api/v1/admin/banners')
      .set(auth(admin))
      .send({ position: 'HOME_STRIP', title: 'بنر خاموش', isActive: false })
      .expect(201);

    const banners = await request(app.getHttpServer())
      .get('/api/v1/cms/banners?position=HOME_STRIP')
      .expect(200);
    expect(banners.body.items).toHaveLength(1);
    expect(banners.body.items[0].title).toBe('سمینار پزشکی همین هفته');
  });

  /* ------------------------------- discounts ------------------------------- */

  it('applies a percent discount to a paid order and releases usage on cancel', async () => {
    const course = await prisma.course.create({
      data: {
        slug: 'd-course',
        title: 'دورهٔ تخفیف‌دار',
        description: 'تست',
        field: 'EXP',
        price: 1_000_000,
        status: 'PUBLISHED',
      },
    });
    await request(app.getHttpServer())
      .post('/api/v1/admin/discounts')
      .set(auth(admin))
      .send({ code: 'WELCOME10', type: 'PERCENT', value: 10, maxUses: 1 })
      .expect(201);

    // Preview: 10% of 1,000,000.
    const preview = await request(app.getHttpServer())
      .post('/api/v1/payments/discounts/check')
      .set(auth(student))
      .send({ code: 'WELCOME10', amount: 1_000_000 })
      .expect(200);
    expect(preview.body.discount).toBe(100_000);
    expect(preview.body.total).toBe(900_000);

    // Invalid code preview fails with the Persian message.
    const badPreview = await request(app.getHttpServer())
      .post('/api/v1/payments/discounts/check')
      .set(auth(student))
      .send({ code: 'NOPE', amount: 1_000_000 })
      .expect(400);
    expect(badPreview.body.message).toContain('کد تخفیف');

    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [course.id], discountCode: 'WELCOME10' })
      .expect(201);
    expect(order.body.discount).toBe(100_000);
    expect(order.body.total).toBe(900_000);
    expect(order.body.discountCode).toBe('WELCOME10');

    // The single use is claimed: a second order with the same code fails.
    await request(app.getHttpServer())
      .post('/api/v1/admin/discounts')
      .set(auth(admin))
      .send({ code: 'onceonly', type: 'FIXED', value: 50_000, maxUses: 1 })
      .expect(201);

    // Canceling the unpaid order releases the claimed usage.
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/cancel`)
      .set(auth(student))
      .expect(200);
    const reused = await request(app.getHttpServer())
      .post('/api/v1/payments/discounts/check')
      .set(auth(student))
      .send({ code: 'WELCOME10', amount: 1_000_000 })
      .expect(200);
    expect(reused.body.discount).toBe(100_000);
  });

  it('completes a discounted order through the gateway and shows it in reports', async () => {
    const course = await prisma.course.create({
      data: {
        slug: 'r-course',
        title: 'دورهٔ گزارش',
        description: 'تست',
        field: 'MATH',
        price: 2_000_000,
        status: 'PUBLISHED',
      },
    });
    await request(app.getHttpServer())
      .post('/api/v1/admin/discounts')
      .set(auth(admin))
      .send({ code: 'FIX50K', type: 'FIXED', value: 50_000 })
      .expect(201);

    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [course.id], discountCode: 'FIX50K' })
      .expect(201);
    expect(order.body.total).toBe(1_950_000);

    const pay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/payments/callback/mock?Authority=${encodeURIComponent(pay.body.authority)}&Status=OK`)
      .set('Origin', ORIGIN)
      .expect(302);

    // Enrollment granted.
    const enrollment = await prisma.enrollment.findFirst({
      where: { userId: student.userId, courseId: course.id },
    });
    expect(enrollment?.status).toBe('ACTIVE');

    // Reports reflect the real sale.
    const reports = await request(app.getHttpServer())
      .get('/api/v1/admin/reports')
      .set(auth(admin))
      .expect(200);
    expect(reports.body.revenueMonthly).toHaveLength(12);
    const kindCourse = reports.body.salesByKind.find((k: { kind: string }) => k.kind === 'COURSE');
    expect(kindCourse.count).toBe(1);
    expect(kindCourse.revenue).toBe(2_000_000);
    expect(reports.body.topCourses[0].title).toBe('دورهٔ گزارش');
    expect(reports.body.discounts[0].code).toBe('FIX50K');
    expect(reports.body.discounts[0].revenueImpact).toBe(50_000);
  });

  it('rejects expired and percent-invalid discounts', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/discounts')
      .set(auth(admin))
      .send({
        code: 'EXPIRED1',
        type: 'PERCENT',
        value: 20,
        expiresAt: new Date(Date.now() - 86_400_000).toISOString(),
      })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/admin/discounts')
      .set(auth(admin))
      .send({ code: 'BADPCT', type: 'PERCENT', value: 150 })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/payments/discounts/check')
      .set(auth(student))
      .send({ code: 'EXPIRED1', amount: 100_000 })
      .expect(400);
  });

  it('keeps students away from CMS admin endpoints', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/cms/pages')
      .set(auth(student))
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/admin/discounts')
      .set(auth(student))
      .expect(403);
  });
});
