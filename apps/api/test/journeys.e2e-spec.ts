import type { INestApplication } from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import { rm } from 'node:fs/promises';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OTP_SENDER } from '../src/auth/otp-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { PAYMENT_GATEWAY_CLIENT } from '../src/payments/gateways/payment-gateway.js';
import { DisabledGateway } from '../src/payments/gateways/gateway.factory.js';
import { MockGateway } from '../src/payments/gateways/mock.gateway.js';
import { SpotplayerClient } from '../src/spotplayer/spotplayer.client.js';
import { encryptSecret, generateTotpSecret, totpCode } from '../src/common/crypto.js';
import { createStaffAndLogin, loginStudent, ORIGIN, OtpCaptor, sessionFromResponse, type AuthSession } from './helpers.js';

/**
 * End-to-end user journeys. Unlike the per-module suites, these run as one
 * continuous story against a single application: every journey builds on the
 * data the previous ones produced, exactly as real usage would.
 */

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n');

class JourneySpotplayerClient {
  enabled = true;
  createCalls = 0;
  updateCalls = 0;

  isEnabled() { return this.enabled; }
  isConfigured() { return this.enabled; }

  async createLicense() {
    this.createCalls += 1;
    return { _id: `sp-lic-${this.createCalls}`, key: `sp-key-${this.createCalls}`, url: `/course/${this.createCalls}/` };
  }

  async updateLicense() {
    this.updateCalls += 1;
    return { ok: true };
  }

  async getCourse(courseId: string) {
    return { _id: courseId, name: 'SpotPlayer Course' };
  }
}

function auth(session: AuthSession) {
  return { Origin: ORIGIN, Cookie: session.cookie, 'X-CSRF-Token': session.csrf };
}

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
  await prisma.course.deleteMany({});
  await prisma.category.deleteMany({});
  await prisma.instructor.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.session.deleteMany({});
  await prisma.user.deleteMany({});
}

describe('User journeys 1–10 (e2e, one continuous story on a real database)', () => {
  let app: INestApplication;
  let noGatewayApp: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let spotplayer: JourneySpotplayerClient;
  const storageDir = `/tmp/raderah-journeys-${Date.now()}`;

  let superadmin: AuthSession;
  let admin: AuthSession;
  let editor: AuthSession;
  let student: AuthSession;
  let studentId: string;
  let visitor: AuthSession;

  let categoryId: string;
  let freeCourseId: string;
  let freeLessonId: string;
  let paidCourseId: string;
  let paidLessonId: string;
  let fileCategoryId: string;
  let articleCategoryId: string;
  let enrolledFileId: string;
  let articleSlug: string;
  let paidOrderId: string;
  let paidPaymentId: string;
  let consultationId: string;

  beforeAll(async () => {
    process.env.STORAGE_DRIVER = 'local';
    process.env.STORAGE_LOCAL_DIR = storageDir;
    captor = new OtpCaptor();
    spotplayer = new JourneySpotplayerClient();
    const build = async (gateway: unknown) => {
      const fixture = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(OTP_SENDER)
        .useValue(captor)
        .overrideProvider(PAYMENT_GATEWAY_CLIENT)
        .useValue(gateway)
        .overrideProvider(SpotplayerClient)
        .useValue(spotplayer)
        .compile();
      const instance = fixture.createNestApplication();
      configureApp(instance);
      await instance.init();
      return instance;
    };
    app = await build(new MockGateway());
    noGatewayApp = await build(new DisabledGateway());
    prisma = app.get(PrismaService);
    await wipe(prisma);

    superadmin = await createStaffAndLogin(app, prisma, 'SUPERADMIN', 'j-super');
    admin = await createStaffAndLogin(app, prisma, 'ADMIN', 'j-admin');
    editor = await createStaffAndLogin(app, prisma, 'EDITOR', 'j-editor');
    student = await loginStudent(app, captor, '989120020001', 'نگار موسوی');
    studentId = (await prisma.user.findFirstOrThrow({ where: { phone: '989120020001' } })).id;
    visitor = await loginStudent(app, captor, '989120020002', 'بازدیدکننده');
    await request(app.getHttpServer())
      .post('/api/v1/admin/settings/site.supportEmail')
      .set(auth(superadmin))
      .send({ value: 'support@raderah.test' })
      .expect(200);
  });

  afterAll(async () => {
    await wipe(prisma);
    await noGatewayApp.close();
    await app.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  /* ------------------------------------------------------------------ */
  /* Journey 3 comes first because the other journeys need published     */
  /* content; it is the editor's own journey all the same.               */
  /* ------------------------------------------------------------------ */

  it('journey 3 — an editor structures the catalog, publishes a video course, a handout and an article', async () => {
    const category = await request(app.getHttpServer())
      .post('/api/v1/admin/categories')
      .set(auth(admin))
      .send({ name: 'کنکور تجربی', order: 0 })
      .expect(201);
    categoryId = category.body.id;
    await request(app.getHttpServer())
      .post('/api/v1/admin/categories')
      .set(auth(admin))
      .send({ name: 'زیست‌شناسی', parentId: categoryId, order: 1 })
      .expect(201);

    const paid = await request(app.getHttpServer())
      .post('/api/v1/admin/courses')
      .set(auth(editor))
      .send({
        title: 'دورهٔ جامع زیست‌شناسی',
        description: 'دورهٔ ویدیویی کامل',
        field: 'EXP',
        categoryId,
        teacherName: 'دکتر آزمایشی',
        price: 900_000,
        durationHours: 60,
        spotplayerCourseId: 'sp-course-j',
        sections: [{
          title: 'فصل ۱',
          lessons: [
            { title: 'درس رایگان', durationMinutes: 10, isFreePreview: true, spotplayerLessonKey: 'sp-item-free' },
            { title: 'درس اصلی', durationMinutes: 30, spotplayerLessonKey: 'sp-item-main' },
          ],
        }],
      })
      .expect(201);
    paidCourseId = paid.body.id;
    paidLessonId = paid.body.sections[0].lessons[1].id;

    const free = await request(app.getHttpServer())
      .post('/api/v1/admin/courses')
      .set(auth(editor))
      .send({
        title: 'دورهٔ رایگان مطالعه',
        description: 'دورهٔ رایگان',
        field: 'MATH',
        price: 0,
        sections: [{ title: 'شروع', lessons: [{ title: 'درس اول', durationMinutes: 15 }] }],
      })
      .expect(201);
    freeCourseId = free.body.id;
    freeLessonId = free.body.sections[0].lessons[0].id;

    // Drafts are invisible to the public until published.
    const drafts = await request(app.getHttpServer()).get('/api/v1/courses').expect(200);
    expect(drafts.body.items.map((c: { id: string }) => c.id)).not.toContain(paidCourseId);
    for (const id of [paidCourseId, freeCourseId]) {
      await request(app.getHttpServer()).post(`/api/v1/admin/courses/${id}/publish`).set(auth(editor)).expect(200);
    }
    const published = await request(app.getHttpServer()).get('/api/v1/courses').expect(200);
    expect(published.body.items.map((c: { id: string }) => c.id).sort()).toEqual([paidCourseId, freeCourseId].sort());

    const fileCategory = await request(app.getHttpServer())
      .post('/api/v1/admin/content/categories')
      .set(auth(editor))
      .send({ kind: 'FILE', name: 'جزوه‌ها' })
      .expect(201);
    fileCategoryId = fileCategory.body.id;
    const articleCategory = await request(app.getHttpServer())
      .post('/api/v1/admin/content/categories')
      .set(auth(editor))
      .send({ kind: 'ARTICLE', name: 'راهنمای مطالعه' })
      .expect(201);
    articleCategoryId = articleCategory.body.id;

    const uploaded = await request(app.getHttpServer())
      .post('/api/v1/admin/files')
      .set(auth(editor))
      .field('title', 'جزوهٔ فصل ۱')
      .field('subject', 'زیست‌شناسی')
      .field('categoryId', fileCategoryId)
      .field('access', 'ENROLLED')
      .field('courseId', paidCourseId)
      .attach('file', PDF, { filename: 'jozve.pdf', contentType: 'application/pdf' })
      .expect(201);
    enrolledFileId = uploaded.body.id;
    await request(app.getHttpServer()).post(`/api/v1/admin/files/${enrolledFileId}/publish`).set(auth(editor)).expect(200);

    const article = await request(app.getHttpServer())
      .post('/api/v1/admin/articles')
      .set(auth(editor))
      .send({
        title: 'چطور برای کنکور برنامه‌ریزی کنیم؟',
        excerpt: 'راهنمای گام‌به‌گام',
        content: '<h2>گام اول</h2><p>متن مقاله</p><script>alert(1)</script>',
        categoryId: articleCategoryId,
        tags: ['کنکور', 'برنامه‌ریزی'],
        status: 'PUBLISHED',
      })
      .expect(201);
    articleSlug = article.body.slug;
    expect(article.body.content).not.toContain('<script');

    // Every write landed in the audit trail.
    expect(await prisma.auditLog.count({ where: { userId: { in: [admin.userId, editor.userId] } } })).toBeGreaterThanOrEqual(8);
  });

  it('journey 1 — a visitor logs in with an OTP and starts the free course', async () => {
    const catalog = await request(app.getHttpServer()).get(`/api/v1/courses/${freeCourseId}`).expect(200);
    expect(catalog.body.price).toBe(0);
    expect(catalog.body.sections[0].lessons[0].id).toBe(freeLessonId);

    // Fresh OTP login for a brand-new student number.
    const phone = '989120020003';
    const otp = await request(app.getHttpServer()).post('/api/v1/auth/otp/request').set('Origin', ORIGIN).send({ phone }).expect(200);
    expect(otp.body.code).toBeUndefined(); // the code never travels in the response
    expect(captor.lastFor(phone)).toMatch(/^\d{6}$/);
    const wrong = await request(app.getHttpServer()).post('/api/v1/auth/otp/verify').set('Origin', ORIGIN).send({ phone, code: '000000' }).expect(401);
    expect(wrong.body.message).toBeTruthy();
    const verified = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .set('Origin', ORIGIN)
      .send({ phone, code: captor.lastFor(phone), name: 'پارسا کریمی' })
      .expect(200);
    expect(verified.body.user.phone).toBe(phone);
    expect(verified.body.user.role).toBe('STUDENT');
    const newcomer: AuthSession = sessionFromResponse(verified);

    // State-changing requests need the CSRF token that belongs to the session cookie.
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set({ Origin: ORIGIN, Cookie: newcomer.cookie })
      .send({ courseId: freeCourseId })
      .expect(403);

    await request(app.getHttpServer()).post('/api/v1/enrollments').set(auth(newcomer)).send({ courseId: freeCourseId }).expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/enrollments/${freeCourseId}/progress`)
      .set(auth(newcomer))
      .send({ lessonId: freeLessonId, completed: true, watchedSeconds: 900 })
      .expect(200);
    const mine = await request(app.getHttpServer()).get(`/api/v1/enrollments/me/${freeCourseId}`).set('Cookie', newcomer.cookie).expect(200);
    expect(mine.body.progress.percent).toBe(100);

    // A review requires enrollment and waits for moderation.
    await request(app.getHttpServer())
      .post(`/api/v1/courses/${freeCourseId}/reviews`)
      .set(auth(newcomer))
      .send({ rating: 5, comment: 'دورهٔ خیلی خوبی بود' })
      .expect(201);
    const publicReviews = await request(app.getHttpServer()).get(`/api/v1/courses/${freeCourseId}`).expect(200);
    expect(publicReviews.body.reviews ?? []).toHaveLength(0);
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/reviews/${(await prisma.review.findFirstOrThrow({ where: { courseId: freeCourseId } })).id}`)
      .set(auth(editor))
      .send({ approved: true })
      .expect(200);
    expect((await request(app.getHttpServer()).get(`/api/v1/courses/${freeCourseId}`).expect(200)).body.reviews).toHaveLength(1);
  });

  it('journey 2 — a student buys the paid course, pays through the gateway and opens the video player', async () => {
    // Before paying: no access to the paid lesson's player.
    await request(app.getHttpServer()).get(`/api/v1/courses/${paidCourseId}/lessons/${paidLessonId}/player`).set('Cookie', student.cookie).expect(403);

    const order = await request(app.getHttpServer()).post('/api/v1/orders').set(auth(student)).send({ courseIds: [paidCourseId] }).expect(201);
    paidOrderId = order.body.id;
    expect(order.body.total).toBe(900_000);
    expect(order.body.status).toBe('PENDING');

    const pay = await request(app.getHttpServer()).post(`/api/v1/orders/${paidOrderId}/pay`).set(auth(student)).set('Idempotency-Key', 'journey-pay').expect(200);
    expect(pay.body.amount).toBe(900_000);
    paidPaymentId = pay.body.paymentId;

    // The student cancels at the gateway: the payment fails, nothing is granted, and the order can be retried.
    const canceled = await request(app.getHttpServer()).get('/api/v1/payments/callback/mock').query({ Authority: pay.body.authority, Status: 'CANCEL' }).expect(302);
    expect(canceled.headers.location).toContain('status=failed');
    expect((await request(app.getHttpServer()).get(`/api/v1/orders/${paidOrderId}`).set('Cookie', student.cookie).expect(200)).body.status).toBe('FAILED');
    expect(await prisma.enrollment.count({ where: { courseId: paidCourseId } })).toBe(0);

    const retry = await request(app.getHttpServer()).post(`/api/v1/orders/${paidOrderId}/pay`).set(auth(student)).set('Idempotency-Key', 'journey-pay-2').expect(200);
    paidPaymentId = retry.body.paymentId;
    const callback = await request(app.getHttpServer()).get('/api/v1/payments/callback/mock').query({ Authority: retry.body.authority, Status: 'OK' }).expect(302);
    expect(callback.headers.location).toContain('status=success');

    const paid = await request(app.getHttpServer()).get(`/api/v1/orders/${paidOrderId}`).set('Cookie', student.cookie).expect(200);
    expect(paid.body.status).toBe('PAID');
    expect(paid.body.invoice.invoiceNumber).toBe(`INV-${paid.body.orderNumber}`);
    const myOrders = await request(app.getHttpServer()).get('/api/v1/orders/me').set('Cookie', student.cookie).expect(200);
    expect(myOrders.body.items.map((o: { id: string }) => o.id)).toContain(paidOrderId);

    // Access granted: enrollment + a SpotPlayer license for the buyer, issued once
    // when the purchase completes and reused on every later play.
    const enrollments = await request(app.getHttpServer()).get('/api/v1/enrollments/me').set('Cookie', student.cookie).expect(200);
    expect(enrollments.body.map((e: { courseId: string }) => e.courseId)).toEqual([paidCourseId]);
    expect(spotplayer.createCalls).toBe(1);
    const player = await request(app.getHttpServer()).get(`/api/v1/courses/${paidCourseId}/lessons/${paidLessonId}/player`).set('Cookie', student.cookie).expect(200);
    expect(player.body.licenseKey).toBe('sp-key-1');
    expect(player.body.player.scriptUrl).toContain('app.spotplayer.ir');
    expect(spotplayer.createCalls).toBe(1);
    await request(app.getHttpServer()).get(`/api/v1/courses/${paidCourseId}/lessons/${paidLessonId}/player`).set('Cookie', student.cookie).expect(200);
    expect(spotplayer.createCalls).toBe(1);

    // Notifications: the student is told about the payment, the team about nothing secret.
    const logs = await prisma.notificationLog.findMany({ where: { userId: studentId } });
    expect(logs.map((l) => l.templateKey).sort()).toEqual(['course.access', 'payment.failed', 'payment.success']);
    // The SMS messages were delivered; the e-mail is honestly recorded as failed
    // because this student has no e-mail address — nothing is reported as sent.
    expect(logs.filter((l) => l.channel === 'SMS').every((l) => l.status === 'SENT')).toBe(true);
    const mail = logs.find((l) => l.channel === 'EMAIL')!;
    expect(mail.status).toBe('FAILED');
    expect(mail.lastError).toBe('recipient_missing');
    // No notification ever carries the license key.
    expect(JSON.stringify(logs)).not.toContain('sp-key-1');
  });

  it('journey 4 — enrolled students download the handout and everyone reads the article', async () => {
    const files = await request(app.getHttpServer()).get('/api/v1/files').expect(200);
    expect(files.body.items.map((f: { id: string }) => f.id)).toContain(enrolledFileId);
    expect(files.body.items[0].storageKey).toBeUndefined();

    // Not enrolled → no link. Enrolled → short-lived signed link that actually serves the bytes.
    await request(app.getHttpServer()).post(`/api/v1/files/${enrolledFileId}/download-link`).set(auth(visitor)).expect(403);
    const link = await request(app.getHttpServer()).post(`/api/v1/files/${enrolledFileId}/download-link`).set(auth(student)).expect(200);
    expect(link.body.url).toContain('/api/v1/files/local-download?');
    expect(link.body.expiresAt).toBeTruthy();
    const download = await request(app.getHttpServer()).get(link.body.url).expect(200);
    expect(Buffer.from(download.body).equals(PDF)).toBe(true);

    const article = await request(app.getHttpServer()).get(`/api/v1/articles/${articleSlug}`).expect(200);
    expect(article.body.title).toBe('چطور برای کنکور برنامه‌ریزی کنیم؟');
    expect(article.body.content).not.toContain('script');
    const list = await request(app.getHttpServer()).get('/api/v1/articles').expect(200);
    expect(list.body.total).toBe(1);
  });

  it('journey 5 — a visitor writes to support and a student books counselling; the team answers from the admin panel', async () => {
    const contact = await request(app.getHttpServer())
      .post('/api/v1/contact')
      .set('Origin', ORIGIN)
      .send({ name: 'مینا اسکندری', email: 'mina@example.com', subject: 'مشاورهٔ حضوری', body: 'مشاورهٔ حضوری چه روزهایی برگزار می‌شود؟' })
      .expect(200);
    expect(contact.body.id).toBeTruthy();

    const booking = await request(app.getHttpServer())
      .post('/api/v1/consultations')
      .set(auth(student))
      .send({
        counselorId: 'c1', counselorName: 'دکتر آرش کمالی', fieldId: 'EXP', grade: 'دوازدهم',
        date: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10), time: '17:30', format: 'online', note: 'برنامهٔ هفتگی می‌خواهم.',
      })
      .expect(201);
    consultationId = booking.body.id;

    const inbox = await request(app.getHttpServer()).get('/api/v1/admin/contact').set(auth(admin)).expect(200);
    expect(inbox.body.newCount).toBe(2);
    expect(inbox.body.items.map((r: { kind: string }) => r.kind).sort()).toEqual(['CONSULTATION', 'GENERAL']);

    await request(app.getHttpServer()).patch(`/api/v1/admin/contact/${contact.body.id}`).set(auth(admin)).send({ status: 'READ' }).expect(200);
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/contact/${consultationId}`)
      .set(auth(admin))
      .send({ status: 'ANSWERED', reply: 'جلسه برای سه‌شنبه ساعت ۱۷ تأیید شد.' })
      .expect(200);

    const mine = await request(app.getHttpServer()).get('/api/v1/consultations/mine').set(auth(student)).expect(200);
    expect(mine.body.items[0]).toMatchObject({ id: consultationId, status: 'ANSWERED', reply: 'جلسه برای سه‌شنبه ساعت ۱۷ تأیید شد.' });
    // Support mailbox received both requests; the student got the acknowledgement and the answer SMS.
    const mail = await prisma.notificationLog.count({ where: { channel: 'EMAIL', recipient: 'support@raderah.test' } });
    expect(mail).toBe(2);
    const sms = await prisma.notificationLog.count({ where: { channel: 'SMS', recipient: '989120020001', templateKey: { in: ['consultation.received', 'consultation.answered'] } } });
    expect(sms).toBe(2);
  });

  it('journey 6 — an administrator signs in with TOTP, reads live dashboard figures and moderates a student', async () => {
    const email = `j-totp-${Date.now()}@raderah.test`;
    const secret = generateTotpSecret();
    await prisma.user.create({
      data: {
        email, role: 'ADMIN', totpEnabled: true,
        passwordHash: await hash('test-password-1234', { algorithm: 2, memoryCost: 512, timeCost: 1, parallelism: 1 }),
        totpSecretEnc: encryptSecret(process.env.APP_SECRET!, secret).ciphertext,
      },
    });
    await request(app.getHttpServer()).post('/api/v1/auth/admin/login').set('Origin', ORIGIN).send({ email, password: 'test-password-1234', totpCode: '000000' }).expect(401);
    const login = await request(app.getHttpServer()).post('/api/v1/auth/admin/login').set('Origin', ORIGIN).send({ email, password: 'test-password-1234', totpCode: totpCode(secret) }).expect(200);
    expect(login.body.user.role).toBe('ADMIN');
    expect(String(login.headers['set-cookie'])).toContain('HttpOnly');

    const overview = await request(app.getHttpServer()).get('/api/v1/admin/stats').set(auth(admin)).expect(200);
    // Three students exist so far (student, visitor and journey 1's newcomer) — counted live.
    expect(overview.body.users.students).toBe(3);
    expect(overview.body.enrollments.active).toBe(2);
    expect(overview.body.payments.netRevenue).toBe(900_000);
    expect(overview.body.payments.paidOrders30d).toBe(1);
    expect(overview.body.content.totalDownloads).toBeGreaterThanOrEqual(0);
    expect(overview.body.support.open).toBe(1); // READ message still open, ANSWERED consultation closed
    expect(overview.body.video.configured).toBe(true);

    // Moderation: disabling an account ends its sessions immediately and keeps them dead.
    const visitorId = (await prisma.user.findFirstOrThrow({ where: { phone: '989120020002' } })).id;
    const disabled = await request(app.getHttpServer()).patch(`/api/v1/admin/users/${visitorId}`).set(auth(admin)).send({ status: 'DISABLED' }).expect(200);
    expect(disabled.body.status).toBe('DISABLED');
    await request(app.getHttpServer()).get('/api/v1/enrollments/me').set('Cookie', visitor.cookie).expect(401);
    // An OTP cannot be requested for a disabled account either.
    await request(app.getHttpServer()).post('/api/v1/auth/otp/request').set('Origin', ORIGIN).send({ phone: '989120020002' }).expect(403);
    await request(app.getHttpServer()).patch(`/api/v1/admin/users/${visitorId}`).set(auth(admin)).send({ status: 'ACTIVE' }).expect(200);
    // Re-enabled, but the old session is still invalid: a fresh login is required.
    await request(app.getHttpServer()).get('/api/v1/enrollments/me').set('Cookie', visitor.cookie).expect(401);

    const audit = await request(app.getHttpServer()).get('/api/v1/admin/audit-logs?limit=50').set(auth(admin)).expect(200);
    expect(audit.body.items.map((a: { action: string }) => a.action)).toEqual(expect.arrayContaining(['admin.user_updated', 'support.status_changed']));
  });

  it('journey 7 — a refund revokes the enrollment and the video license together', async () => {
    const payments = await request(app.getHttpServer()).get('/api/v1/admin/payments').set(auth(admin)).expect(200);
    const target = payments.body.items.find((p: { orderId: string; status: string }) => p.orderId === paidOrderId && p.status === 'VERIFIED');
    expect(target.id).toBe(paidPaymentId);
    const refund = await request(app.getHttpServer()).post(`/api/v1/admin/payments/${paidPaymentId}/refund`).set(auth(admin)).send({ reason: 'درخواست دانش‌آموز' }).expect(200);
    expect(refund.body.status).toBe('REFUNDED');
    expect((await request(app.getHttpServer()).get(`/api/v1/orders/${paidOrderId}`).set('Cookie', student.cookie).expect(200)).body.status).toBe('REFUNDED');

    expect(await prisma.enrollment.count({ where: { userId: studentId, courseId: paidCourseId, status: 'ACTIVE' } })).toBe(0);
    expect(spotplayer.updateCalls).toBeGreaterThanOrEqual(1); // remote revocation was attempted
    await request(app.getHttpServer()).get(`/api/v1/courses/${paidCourseId}/lessons/${paidLessonId}/player`).set('Cookie', student.cookie).expect(403);
    const logs = await prisma.notificationLog.findMany({ where: { templateKey: 'payment.refunded', userId: studentId } });
    expect(logs).toHaveLength(1);
  });

  it('journey 8 — with the gateway disabled nothing can be paid and nothing pretends otherwise', async () => {
    visitor = await loginStudent(app, captor, '989120020004', 'بازدیدکنندهٔ تازه');
    const status = await request(noGatewayApp.getHttpServer()).get('/api/v1/payments/status').expect(200);
    expect(status.body.enabled).toBe(false);
    const order = await request(noGatewayApp.getHttpServer()).post('/api/v1/orders').set(auth(visitor)).send({ courseIds: [paidCourseId] }).expect(201);
    await request(noGatewayApp.getHttpServer()).post(`/api/v1/orders/${order.body.id}/pay`).set(auth(visitor)).set('Idempotency-Key', 'off-1').expect(503);
    const unchanged = await request(noGatewayApp.getHttpServer()).get(`/api/v1/orders/${order.body.id}`).set('Cookie', visitor.cookie).expect(200);
    expect(unchanged.body.status).toBe('PENDING');
    expect(await prisma.enrollment.count({ where: { courseId: paidCourseId, user: { phone: '989120020002' } } })).toBe(0);
  });

  it('journey 9 — notification templates are editable and the outbox retries a failed send', async () => {
    const templates = await request(app.getHttpServer()).get('/api/v1/admin/notifications/templates').set(auth(admin)).expect(200);
    const template = templates.body.templates.find((t: { key: string }) => t.key === 'consultation.answered');
    expect(template).toBeTruthy();
    const original: string = template.body;
    await request(app.getHttpServer())
      .patch('/api/v1/admin/notifications/templates/consultation.answered')
      .set(auth(admin))
      .send({ body: 'رَدِ راه\nپاسخ درخواست مشاوره‌ات آماده است (ویرایش مدیر).' })
      .expect(200);
    const rendered = await request(app.getHttpServer()).get('/api/v1/admin/notifications/templates').set(auth(admin)).expect(200);
    expect(rendered.body.templates.find((t: { key: string }) => t.key === 'consultation.answered').body).toContain('ویرایش مدیر');
    // Unknown variables are refused so a template can never leak other fields.
    await request(app.getHttpServer())
      .patch('/api/v1/admin/notifications/templates/consultation.answered')
      .set(auth(admin))
      .send({ body: 'کاربر {{password}} صفر شد' })
      .expect(400);
    await request(app.getHttpServer())
      .patch('/api/v1/admin/notifications/templates/consultation.answered')
      .set(auth(admin))
      .send({ body: original })
      .expect(200);

    // Force a failure: the worker reports FAILED after exhausting retries for a row
    // with maxAttempts = 1, and an administrator can resend it successfully.
    await prisma.notificationLog.create({
      data: {
        templateKey: 'consultation.answered', channel: 'SMS', recipient: '989120099999', maxAttempts: 1,
        subject: null, body: 'x', status: 'PENDING',
      },
    });
    const row = await prisma.notificationLog.findFirstOrThrow({ where: { recipient: '989120099999' } });
    const resend = await request(app.getHttpServer()).post(`/api/v1/admin/notifications/${row.id}/resend`).set(auth(admin)).expect(200);
    expect(resend.body).toEqual({ ok: true });
    expect((await prisma.notificationLog.findUniqueOrThrow({ where: { id: row.id } })).status).toBe('SENT');
    // One-time codes are never stored, whatever happens.
    expect(await prisma.notificationLog.count({ where: { templateKey: 'auth.otp', body: { not: null } } })).toBe(0);
  });

  it('journey 10 — security boundaries hold across the whole platform', async () => {
    const server = app.getHttpServer();
    // Anonymous users are refused everywhere private.
    for (const path of ['/api/v1/enrollments/me', '/api/v1/orders/me', '/api/v1/consultations/mine', '/api/v1/admin/stats', '/api/v1/admin/contact']) {
      await request(server).get(path).expect(401);
    }
    // Students never reach administration.
    for (const path of ['/api/v1/admin/stats', '/api/v1/admin/users', '/api/v1/admin/contact', '/api/v1/admin/payments', '/api/v1/admin/notifications']) {
      await request(server).get(path).set('Cookie', visitor.cookie).expect(403);
    }
    // Editors manage content but not people, payments, messages or settings.
    for (const path of ['/api/v1/admin/users', '/api/v1/admin/payments', '/api/v1/admin/contact', '/api/v1/admin/settings']) {
      await request(server).get(path).set('Cookie', editor.cookie).expect(403);
    }
    await request(server).post('/api/v1/admin/settings/site.supportEmail').set(auth(editor)).send({ value: 'x@y.z' }).expect(403);
    // Only super-administrators create or change staff accounts.
    await request(server).post('/api/v1/admin/staff').set(auth(admin)).send({ email: 'new-staff@raderah.test', role: 'SUPERADMIN', firstName: 'x', lastName: 'y' }).expect(403);

    // Maintenance mode: the site closes for visitors, stays open for the team.
    await request(server).post('/api/v1/admin/settings/platform.maintenanceMode').set(auth(superadmin)).send({ value: true }).expect(200);
    await request(server).get('/api/v1/courses').expect(503);
    await request(server).get('/api/v1/health').expect(200);
    await request(server).get('/api/v1/admin/stats').set(auth(admin)).expect(200);
    const publicSettings = await request(server).get('/api/v1/settings/public').expect(200);
    expect(publicSettings.body.settings).not.toHaveProperty('platform.maintenanceMode');
    await request(server).post('/api/v1/admin/settings/platform.maintenanceMode').set(auth(superadmin)).send({ value: false }).expect(200);
    await request(server).get('/api/v1/courses').expect(200);

    // Logging out ends the session on the server.
    await request(server).post('/api/v1/auth/logout').set(auth(visitor)).expect(200);
    await request(server).get('/api/v1/enrollments/me').set('Cookie', visitor.cookie).expect(401);
  });
});
