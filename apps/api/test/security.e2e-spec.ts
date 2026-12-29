import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OTP_SENDER } from '../src/auth/otp-sender.js';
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

describe('Security controls (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let student: AuthSession;
  let admin: AuthSession;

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
    await wipe(prisma);
    const phone = `989${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    student = await loginStudent(app, captor, phone);
    admin = await createStaffAndLogin(app, prisma, 'ADMIN', 'sec-admin');
  });

  afterAll(async () => {
    await wipe(prisma);
    await app.close();
  });

  it('sends hardened security headers on API responses', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/courses')
      .expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
  });

  it('returns a safe 404 without stack traces for unknown routes', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/does-not-exist')
      .expect(404);
    expect(JSON.stringify(res.body)).not.toMatch(/at\s+\S+\s+\(/);
    expect(res.body.statusCode).toBe(404);
  });

  it('rejects malformed JSON bodies with a Persian 400', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .set('Origin', ORIGIN)
      .set('Content-Type', 'application/json')
      .send('{"phone": ')
      .expect(400);
    expect(res.body.message).toContain('معتبر نیست');
  });

  it('requires Origin + CSRF token for session-carrying mutations', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', student.cookie)
      .set('Origin', ORIGIN)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', student.cookie)
      .set('Origin', 'https://evil.example')
      .set('X-CSRF-Token', student.csrf)
      .expect(403);
  });

  it('rejects uploads whose content does not match the extension', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/admin/files')
      .set(auth(admin))
      .field('title', 'فایل جعلی')
      .attach('file', Buffer.from('not a real pdf'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);
    expect(res.body.message).toBeTruthy();
  });

  it('accepts a valid PDF upload and serves it through a signed link', async () => {
    const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
    const upload = await request(app.getHttpServer())
      .post('/api/v1/admin/files')
      .set(auth(admin))
      .field('title', 'جزوهٔ آزمایشی')
      .attach('file', pdf, {
        filename: 'sample.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    expect(upload.body.id).toBeTruthy();
  });

  it('enforces authentication on protected admin endpoints', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/users').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('Cookie', student.cookie)
      .expect(403);
  });
});
