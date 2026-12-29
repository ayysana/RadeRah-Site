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
  await prisma.supportRequest.deleteMany({});
  await prisma.notificationLog.deleteMany({});
  await prisma.otpRequest.deleteMany({});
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

describe('Student support tickets (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let admin: AuthSession;
  let student: AuthSession;
  let other: AuthSession;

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
    admin = await createStaffAndLogin(app, prisma, 'ADMIN');
    student = await loginStudent(app, captor, '989120020001', 'نگار موسوی');
    other = await loginStudent(app, captor, '989120020002', 'بازدیدکننده');
  });

  it('opens a ticket, sees it in the dashboard list and gets the team reply', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set(auth(student))
      .send({ subject: 'سوال دربارهٔ دورهٔ زیست', body: 'ویدیوی جلسهٔ ۳ برای من باز نمی‌شود؛ بررسی می‌کنید؟' })
      .expect(200);
    expect(created.body.id).toBeTruthy();

    // Visible in the admin inbox as a GENERAL request from the signed-in student.
    const inbox = await request(app.getHttpServer())
      .get('/api/v1/admin/contact?status=NEW')
      .set(auth(admin))
      .expect(200);
    expect(inbox.body.total).toBe(1);
    expect(inbox.body.items[0].userId).toBe(student.userId);
    expect(inbox.body.items[0].name).toBe('نگار موسوی');

    // The student sees their own list.
    const mine = await request(app.getHttpServer())
      .get('/api/v1/support/tickets/mine')
      .set(auth(student))
      .expect(200);
    expect(mine.body.items).toHaveLength(1);
    expect(mine.body.items[0].subject).toBe('سوال دربارهٔ دورهٔ زیست');

    // Another student sees nothing.
    const otherMine = await request(app.getHttpServer())
      .get('/api/v1/support/tickets/mine')
      .set(auth(other))
      .expect(200);
    expect(otherMine.body.items).toHaveLength(0);

    // Staff answers; the reply appears for the student.
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/contact/${inbox.body.items[0].id}`)
      .set(auth(admin))
      .send({ status: 'ANSWERED', reply: 'بررسی شد؛ لینک ویدیو اصلاح شد. دوباره تلاش کن.' })
      .expect(200);
    const answered = await request(app.getHttpServer())
      .get('/api/v1/support/tickets/mine')
      .set(auth(student))
      .expect(200);
    expect(answered.body.items[0].reply).toContain('اصلاح شد');
    expect(answered.body.items[0].status).toBe('ANSWERED');
  });

  it('caps open tickets per student and validates the body', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set(auth(student))
      .send({ subject: 'اول', body: 'متن بلند پیام اول برای آزمون' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set(auth(student))
      .send({ subject: 'دوم', body: 'متن بلند پیام دوم برای آزمون' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set(auth(student))
      .send({ subject: 'سوم', body: 'متن بلند پیام سوم برای آزمون' })
      .expect(200);
    const fourth = await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set(auth(student))
      .send({ subject: 'چهارم', body: 'متن بلند پیام چهارم برای آزمون' })
      .expect(400);
    expect(fourth.body.message).toContain('پیام باز');

    // Short bodies are rejected by validation.
    await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set(auth(other))
      .send({ subject: 'کوتاه', body: 'کم' })
      .expect(400);
  });

  it('requires a signed-in student session', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/support/tickets')
      .set('Origin', ORIGIN)
      .send({ subject: 'بی‌نشست', body: 'متن بلند پیام بدون نشست' })
      .expect(401);
  });
});
