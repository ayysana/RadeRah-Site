import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OTP_SENDER } from '../src/auth/otp-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SpotplayerClient } from '../src/spotplayer/spotplayer.client.js';
import { PAYMENT_GATEWAY_CLIENT } from '../src/payments/gateways/payment-gateway.js';
import { MockGateway } from '../src/payments/gateways/mock.gateway.js';
import {
  createStaffAndLogin,
  ORIGIN,
  OtpCaptor,
  sessionFromResponse,
  type AuthSession,
} from './helpers.js';

const PDF = Buffer.from(
  '%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n',
);

class FakeSpotplayerClient {
  createCalls = 0;

  isEnabled(): boolean {
    return true;
  }

  isConfigured(): boolean {
    return true;
  }

  async createLicense() {
    this.createCalls += 1;
    return {
      _id: `sp-lic-${this.createCalls}`,
      key: `sp-key-${this.createCalls}`,
      url: `/course/${this.createCalls}/`,
    };
  }

  async updateLicense() {
    return { ok: true };
  }

  async getCourse(courseId: string) {
    return { _id: courseId, name: 'SpotPlayer Course' };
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

/**
 * End-to-end acceptance of the ten user journeys from the Phase 9 brief,
 * exercised in order against the real database, the real HTTP stack and
 * the deterministic mock gateway / fake SpotPlayer client.
 */
describe('Full platform journey (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let gateway: MockGateway;
  let spotplayer: FakeSpotplayerClient;

  let admin: AuthSession;
  let student: AuthSession;
  let otherStudent: AuthSession;

  let categoryId: string;
  let freeCourseId: string;
  let paidCourseId: string;
  let paidCourseSlug: string;
  let paidLessonId: string;
  let paidPreviewLessonId: string;
  let fileId: string;
  let articleSlug: string;
  let orderId: string;
  let paymentId: string;

  beforeAll(async () => {
    captor = new OtpCaptor();
    gateway = new MockGateway();
    spotplayer = new FakeSpotplayerClient();
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OTP_SENDER)
      .useValue(captor)
      .overrideProvider(PAYMENT_GATEWAY_CLIENT)
      .useValue(gateway)
      .overrideProvider(SpotplayerClient)
      .useValue(spotplayer)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    await wipe(prisma);
    admin = await createStaffAndLogin(app, prisma, 'ADMIN', 'journey-admin');
  });

  afterAll(async () => {
    await wipe(prisma);
    await app.close();
  });

  it('1. student registers and logs in with an OTP', async () => {
    const phone = `989${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .set('Origin', ORIGIN)
      .send({ phone })
      .expect(200);

    const verify = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .set('Origin', ORIGIN)
      .send({ phone, code: captor.lastFor(phone), name: 'دانشجوی سفر کامل' })
      .expect(200);
    expect(verify.body.user.role).toBe('STUDENT');
    student = sessionFromResponse(verify);

    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', student.sessionCookie)
      .expect(200);
    expect(me.body.user.name).toBe('دانشجوی سفر کامل');

    // A second student is used later to prove access isolation.
    const otherPhone = `989${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .set('Origin', ORIGIN)
      .send({ phone: otherPhone })
      .expect(200);
    const otherVerify = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .set('Origin', ORIGIN)
      .send({ phone: otherPhone, code: captor.lastFor(otherPhone), name: 'دانشجوی دیگر' })
      .expect(200);
    otherStudent = sessionFromResponse(otherVerify);
  });

  it('2. admin builds the catalog: category, free and paid courses with lessons', async () => {
    const category = await request(app.getHttpServer())
      .post('/api/v1/admin/categories')
      .set(auth(admin))
      .send({ name: 'کنکور تجربی', slug: 'konkur-exp' })
      .expect(201);
    categoryId = category.body.id;

    const free = await request(app.getHttpServer())
      .post('/api/v1/admin/courses')
      .set(auth(admin))
      .send({
        title: 'دورهٔ رایگان آشنایی',
        description: 'شروع مسیر مطالعه',
        field: 'EXP',
        price: 0,
        categoryId,
        sections: [
          {
            title: 'فصل اول',
            lessons: [{ title: 'درس آشنایی', durationMinutes: 8 }],
          },
        ],
      })
      .expect(201);
    freeCourseId = free.body.id;

    const paid = await request(app.getHttpServer())
      .post('/api/v1/admin/courses')
      .set(auth(admin))
      .send({
        title: 'دورهٔ جامع ویدیویی',
        description: 'دورهٔ کامل با ویدیوی محافظت‌شده',
        field: 'EXP',
        price: 350_000,
        categoryId,
        spotplayerCourseId: 'sp-course-journey',
        sections: [
          {
            title: 'فصل اول',
            lessons: [
              {
                title: 'درس پیش‌نمایش',
                durationMinutes: 5,
                isFreePreview: true,
                spotplayerLessonKey: 'sp-item-preview',
              },
              {
                title: 'درس اصلی',
                durationMinutes: 25,
                spotplayerLessonKey: 'sp-item-paid',
              },
            ],
          },
        ],
      })
      .expect(201);
    paidCourseId = paid.body.id;
    paidCourseSlug = paid.body.slug;
    paidPreviewLessonId = paid.body.sections[0].lessons[0].id;
    paidLessonId = paid.body.sections[0].lessons[1].id;

    await request(app.getHttpServer())
      .post(`/api/v1/admin/courses/${freeCourseId}/publish`)
      .set(auth(admin))
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/courses/${paidCourseId}/publish`)
      .set(auth(admin))
      .expect(200);
  });

  it('3. student browses categories and published courses', async () => {
    const categories = await request(app.getHttpServer())
      .get('/api/v1/categories')
      .expect(200);
    expect(
      (categories.body.categories as Array<{ id: string }>).some(
        (c) => c.id === categoryId,
      ),
    ).toBe(true);

    const list = await request(app.getHttpServer())
      .get('/api/v1/courses')
      .query({ field: 'EXP' })
      .expect(200);
    expect(list.body.total).toBe(2);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/courses/${paidCourseSlug}`)
      .expect(200);
    expect(detail.body.title).toBe('دورهٔ جامع ویدیویی');
    expect(detail.body.price).toBe(350_000);
    expect(detail.body.sections).toHaveLength(1);
    expect(detail.body.sections[0].lessons).toHaveLength(2);
    expect(detail.body.sections[0].lessons[0].isFreePreview).toBe(true);
  });

  it('4. student enrolls in the free course and sees it on the dashboard', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set(auth(student))
      .send({ courseId: freeCourseId })
      .expect(201);

    const mine = await request(app.getHttpServer())
      .get('/api/v1/enrollments/me')
      .set('Cookie', student.sessionCookie)
      .expect(200);
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0].courseId).toBe(freeCourseId);
    expect(mine.body[0].progress.percent).toBe(0);
  });

  it('5. student buys the paid course through the gateway and gets access', async () => {
    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .set('Idempotency-Key', 'journey-order-1')
      .send({ courseIds: [paidCourseId] })
      .expect(201);
    orderId = order.body.id;
    expect(order.body.status).toBe('PENDING');
    expect(order.body.total).toBe(350_000);

    const pay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${orderId}/pay`)
      .set(auth(student))
      .set('Idempotency-Key', 'journey-pay-1')
      .expect(200);
    paymentId = pay.body.paymentId;
    expect(pay.body.redirectUrl).toContain('/payments/callback/mock');

    const callback = await request(app.getHttpServer())
      .get('/api/v1/payments/callback/mock')
      .query({ Authority: pay.body.authority, Status: 'OK' })
      .expect(302);
    expect(callback.headers.location).toContain('status=success');

    const paid = await request(app.getHttpServer())
      .get(`/api/v1/orders/${orderId}`)
      .set('Cookie', student.sessionCookie)
      .expect(200);
    expect(paid.body.status).toBe('PAID');
    expect(paid.body.invoice).toBeTruthy();
    expect(paid.body.payments[0].status).toBe('VERIFIED');

    const enrollments = await request(app.getHttpServer())
      .get('/api/v1/enrollments/me')
      .set('Cookie', student.sessionCookie)
      .expect(200);
    expect(
      (enrollments.body as Array<{ courseId: string; source: string }>).some(
        (e) => e.courseId === paidCourseId && e.source === 'PURCHASE',
      ),
    ).toBe(true);
  });

  it('6. student accesses authorized course content; others are denied', async () => {
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/enrollments/me/${paidCourseId}`)
      .set('Cookie', student.sessionCookie)
      .expect(200);
    expect(detail.body.sections[0].lessons).toHaveLength(2);

    await request(app.getHttpServer())
      .get(`/api/v1/enrollments/me/${paidCourseId}`)
      .set('Cookie', otherStudent.sessionCookie)
      .expect(403);
  });

  it('7. student watches an authorized SpotPlayer lesson', async () => {
    const player = await request(app.getHttpServer())
      .get(`/api/v1/courses/${paidCourseId}/lessons/${paidLessonId}/player`)
      .set('Cookie', student.sessionCookie)
      .expect(200);
    expect(player.body.licenseKey).toBe('sp-key-1');
    expect(player.body.spotplayerCourseId).toBe('sp-course-journey');
    expect(player.body.spotplayerItemId).toBe('sp-item-paid');
    expect(player.body.player.scriptUrl).toContain('app.spotplayer.ir');
    expect(player.body.player.cookieUrl).toBe('/api/v1/spotplayer/cookie');

    // A non-enrolled student cannot obtain a license.
    await request(app.getHttpServer())
      .get(`/api/v1/courses/${paidCourseId}/lessons/${paidLessonId}/player`)
      .set('Cookie', otherStudent.sessionCookie)
      .expect(403);

    // Free-preview lessons stay open without enrollment.
    const preview = await request(app.getHttpServer())
      .get(`/api/v1/courses/${paidCourseId}/lessons/${paidPreviewLessonId}/player`)
      .set('Cookie', otherStudent.sessionCookie)
      .expect(200);
    expect(preview.body.spotplayerItemId).toBe('sp-item-preview');
  });

  it('8. admin uploads an educational file and the student downloads it', async () => {
    const contentCategory = await request(app.getHttpServer())
      .post('/api/v1/admin/content/categories')
      .set(auth(admin))
      .send({ kind: 'FILE', name: 'جزوه‌های درسی', slug: 'journey-files' })
      .expect(201);

    const uploaded = await request(app.getHttpServer())
      .post('/api/v1/admin/files')
      .set(auth(admin))
      .field('title', 'جزوهٔ فصل اول')
      .field('categoryId', contentCategory.body.id)
      .field('access', 'PUBLIC')
      .attach('file', PDF, { filename: 'jozve.pdf', contentType: 'application/pdf' })
      .expect(201);
    fileId = uploaded.body.id;

    await request(app.getHttpServer())
      .post(`/api/v1/admin/files/${fileId}/publish`)
      .set(auth(admin))
      .expect(200);

    const list = await request(app.getHttpServer())
      .get('/api/v1/files')
      .expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].canDownload).toBe(true);

    const link = await request(app.getHttpServer())
      .post(`/api/v1/files/${fileId}/download-link`)
      .set('Origin', ORIGIN)
      .expect(200);
    const download = await request(app.getHttpServer())
      .get(link.body.url)
      .expect(200);
    expect(download.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(download.body).equals(PDF)).toBe(true);
  });

  it('9. admin publishes an article and the student reads it', async () => {
    const articleCategory = await request(app.getHttpServer())
      .post('/api/v1/admin/content/categories')
      .set(auth(admin))
      .send({ kind: 'ARTICLE', name: 'راهنمای مطالعه', slug: 'journey-articles' })
      .expect(201);

    const created = await request(app.getHttpServer())
      .post('/api/v1/admin/articles')
      .set(auth(admin))
      .send({
        title: 'برنامهٔ مطالعهٔ هفتگی',
        excerpt: 'یک برنامهٔ ساده برای هفته‌های باقی‌مانده',
        content: '<h2>هفتهٔ اول</h2><p>متن کامل مقاله</p><script>alert(1)</script>',
        categoryId: articleCategory.body.id,
        tags: ['برنامه‌ریزی'],
        status: 'PUBLISHED',
      })
      .expect(201);
    articleSlug = created.body.slug;
    expect(created.body.content).not.toContain('script');

    const list = await request(app.getHttpServer())
      .get('/api/v1/articles')
      .expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].content).toBeUndefined();

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/articles/${articleSlug}`)
      .expect(200);
    expect(detail.body.content).toContain('<p>متن کامل مقاله</p>');
    expect(detail.body.viewCount).toBe(1);
  });

  it('10. student progress is persisted and shown on the dashboard', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/enrollments/${paidCourseId}/progress`)
      .set(auth(student))
      .send({ lessonId: paidLessonId, completed: true, watchedSeconds: 1500 })
      .expect(200);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/enrollments/me/${paidCourseId}`)
      .set('Cookie', student.sessionCookie)
      .expect(200);
    expect(detail.body.progress.percent).toBeGreaterThan(0);
    expect(
      (detail.body.sections[0].lessons as Array<{ id: string; completed: boolean }>).find(
        (l) => l.id === paidLessonId,
      )?.completed,
    ).toBe(true);

    const mine = await request(app.getHttpServer())
      .get('/api/v1/enrollments/me')
      .set('Cookie', student.sessionCookie)
      .expect(200);
    const paidEntry = (
      mine.body as Array<{ courseId: string; progress: { percent: number } }>
    ).find((e) => e.courseId === paidCourseId);
    expect(paidEntry?.progress.percent).toBeGreaterThan(0);
  });

  it('11. admin manages students, enrollments, content, orders and licenses', async () => {
    const stats = await request(app.getHttpServer())
      .get('/api/v1/admin/stats')
      .set('Cookie', admin.sessionCookie)
      .expect(200);
    expect(stats.body.users.total).toBeGreaterThanOrEqual(3);
    expect(stats.body.courses.published).toBe(2);
    expect(stats.body.orders.revenue).toBe(350_000);
    expect(stats.body.files.published).toBe(1);
    expect(stats.body.articles.published).toBe(1);
    expect(stats.body.licenses.total).toBeGreaterThanOrEqual(1);

    const users = await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('Cookie', admin.sessionCookie)
      .expect(200);
    expect(users.body.total).toBeGreaterThanOrEqual(3);

    const enrollments = await request(app.getHttpServer())
      .get('/api/v1/admin/enrollments')
      .set('Cookie', admin.sessionCookie)
      .expect(200);
    expect(enrollments.body.total).toBe(2);

    const orders = await request(app.getHttpServer())
      .get('/api/v1/admin/orders')
      .set('Cookie', admin.sessionCookie)
      .expect(200);
    expect(orders.body.total).toBe(1);

    const payments = await request(app.getHttpServer())
      .get('/api/v1/admin/payments')
      .set('Cookie', admin.sessionCookie)
      .expect(200);
    expect(payments.body.total).toBe(1);
    expect(payments.body.items[0].id).toBe(paymentId);

    const reports = await request(app.getHttpServer())
      .get('/api/v1/admin/payments/reports')
      .set('Cookie', admin.sessionCookie)
      .expect(200);
    expect(reports.body.totals.paidAmount).toBe(350_000);
    expect(reports.body.totals.paidCount).toBe(1);

    const licenses = await request(app.getHttpServer())
      .get('/api/v1/admin/spotplayer/licenses')
      .set('Cookie', admin.sessionCookie)
      .expect(200);
    // One license for the enrolled student, plus one for the free-preview viewer.
    expect(licenses.body.total).toBe(2);
    expect(licenses.body.items[0].licenseKeyEnc).toBeUndefined();

    const files = await request(app.getHttpServer())
      .get('/api/v1/admin/files')
      .set('Cookie', admin.sessionCookie)
      .expect(200);
    expect(files.body.total).toBe(1);

    const articles = await request(app.getHttpServer())
      .get('/api/v1/admin/articles')
      .set('Cookie', admin.sessionCookie)
      .expect(200);
    expect(articles.body.total).toBe(1);

    const audit = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .set('Cookie', admin.sessionCookie)
      .expect(200);
    expect(audit.body.total).toBeGreaterThan(0);
  });
});
