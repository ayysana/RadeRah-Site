import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OTP_SENDER } from '../src/auth/otp-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  createStaffAndLogin, loginStudent, ORIGIN, OtpCaptor, type AuthSession,
} from './helpers.js';

async function wipe(prisma: PrismaService) {
  await prisma.supportRequest.deleteMany({});
  await prisma.otpRequest.deleteMany({});
  await prisma.notificationLog.deleteMany({});
  await prisma.systemSetting.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.session.deleteMany({});
  await prisma.user.deleteMany({});
}

function auth(session: AuthSession) {
  return { Origin: ORIGIN, Cookie: session.cookie, 'X-CSRF-Token': session.csrf };
}

const ORIGIN_HEADERS = { Origin: ORIGIN };
const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

describe('Support requests — contact form, seminar interest, counselling bookings (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let superadmin: AuthSession;
  let admin: AuthSession;
  let editor: AuthSession;
  let student: AuthSession;
  let studentId: string;
  const supportEmail = 'support@raderah.test';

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
    await wipe(prisma);
    superadmin = await createStaffAndLogin(app, prisma, 'SUPERADMIN', 'support-super');
    admin = await createStaffAndLogin(app, prisma, 'ADMIN', 'support-admin');
    editor = await createStaffAndLogin(app, prisma, 'EDITOR', 'support-editor');
    student = await loginStudent(app, captor, '989120010001', 'نگار موسوی');
    studentId = (await prisma.user.findFirstOrThrow({ where: { phone: '989120010001' } })).id;
    await request(app.getHttpServer())
      .post('/api/v1/admin/settings/site.supportEmail')
      .set(auth(superadmin))
      .send({ value: supportEmail })
      .expect(200);
  });

  afterAll(async () => {
    await wipe(prisma);
    await app.close();
  });

  afterEach(async () => {
    await prisma.supportRequest.deleteMany({});
    await prisma.notificationLog.deleteMany({});
  });

  const validContact = () => ({
    name: 'رضا قاسمی',
    email: 'Reza@Example.com ',
    phone: '09120001111',
    subject: 'سؤال دربارهٔ دورهٔ پزشکی',
    body: 'آیا دورهٔ جامع پزشکی برای داوطلبان پشت‌کنکوری هم مناسب است؟',
  });

  it('stores a general message and e-mails the support mailbox through the outbox', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/contact')
      .set(ORIGIN_HEADERS)
      .set('User-Agent', 'TestBrowser/1.0')
      .send(validContact())
      .expect(200);
    expect(res.body.ok).toBe(true);
    const row = await prisma.supportRequest.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.kind).toBe('GENERAL');
    expect(row.status).toBe('NEW');
    expect(row.email).toBe('reza@example.com');
    expect(row.userId).toBeNull();
    expect(row.userAgent).toBe('TestBrowser/1.0');
    expect(row.ipAddress).toBeTruthy();

    const mail = await prisma.notificationLog.findMany({ where: { templateKey: 'contact.message' } });
    expect(mail).toHaveLength(1);
    expect(mail[0].channel).toBe('EMAIL');
    expect(mail[0].recipient).toBe(supportEmail);
    expect(mail[0].status).toBe('SENT'); // console provider in tests
    expect(await prisma.auditLog.count({ where: { action: 'contact.created', entityId: row.id } })).toBe(1);
  });

  it('rejects invalid submissions without storing anything', async () => {
    const agent = request(app.getHttpServer()).post('/api/v1/contact').set(ORIGIN_HEADERS);
    await agent.send({ ...validContact(), body: 'کوتاه' }).expect(400);
    await request(app.getHttpServer()).post('/api/v1/contact').set(ORIGIN_HEADERS).send({ ...validContact(), email: 'not-an-email' }).expect(400);
    await request(app.getHttpServer()).post('/api/v1/contact').set(ORIGIN_HEADERS).send({ ...validContact(), admin: true }).expect(400);
    expect(await prisma.supportRequest.count()).toBe(0);
    expect(await prisma.notificationLog.count()).toBe(0);
    // A cookie-less visitor request carries no ambient authority, so the Origin
    // check does not apply to it; a *signed-in* student's request from a foreign
    // origin is refused (CSRF) before it reaches the controller.
    await request(app.getHttpServer()).post('/api/v1/contact').set({ Origin: 'https://evil.example' }).send(validContact()).expect(200);
    await prisma.supportRequest.deleteMany({});
    await request(app.getHttpServer())
      .post('/api/v1/consultations')
      .set({ ...auth(student), Origin: 'https://evil.example' })
      .send({ counselorId: 'c1', counselorName: 'دکتر', fieldId: 'exp', grade: 'دوازدهم', date: tomorrow, time: '17:30', format: 'online' })
      .expect(403);
    expect(await prisma.supportRequest.count()).toBe(0);
  });

  it('silently drops bot submissions that fill the honeypot', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/contact')
      .set(ORIGIN_HEADERS)
      .send({ ...validContact(), company: 'Spam Inc' })
      .expect(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.id).toBeUndefined();
    expect(await prisma.supportRequest.count()).toBe(0);
    expect(await prisma.notificationLog.count()).toBe(0);
  });

  it('records seminar interest with its title and uses the seminar template', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/contact')
      .set(ORIGIN_HEADERS)
      .send({ ...validContact(), subject: 'درخواست شرکت در سمینار: پزشکی', seminarTitle: 'پزشکی' })
      .expect(200);
    const row = await prisma.supportRequest.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.kind).toBe('SEMINAR');
    expect(row.details).toEqual({ seminarTitle: 'پزشکی' });
    const mail = await prisma.notificationLog.findMany({ where: { templateKey: 'seminar.request' } });
    expect(mail).toHaveLength(1);
    expect(mail[0].recipient).toBe(supportEmail);
  });

  it('keeps the message even when no support mailbox is configured', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/settings/site.supportEmail/reset')
      .set(auth(superadmin))
      .expect(200);
    try {
      const res = await request(app.getHttpServer()).post('/api/v1/contact').set(ORIGIN_HEADERS).send(validContact()).expect(200);
      expect(await prisma.supportRequest.count({ where: { id: res.body.id } })).toBe(1);
      expect(await prisma.notificationLog.count()).toBe(0);
    } finally {
      await request(app.getHttpServer())
        .post('/api/v1/admin/settings/site.supportEmail')
        .set(auth(superadmin))
        .send({ value: supportEmail })
        .expect(200);
    }
  });

  describe('counselling requests', () => {
    const booking = () => ({
      counselorId: 'c1',
      counselorName: 'دکتر آرش کمالی',
      fieldId: 'exp',
      grade: 'دوازدهم',
      date: tomorrow,
      time: '17:30',
      format: 'online',
      note: 'برنامهٔ هفتگی می‌خواهم.',
      quotedPrice: 450_000,
    });

    it('requires a signed-in student', async () => {
      await request(app.getHttpServer()).post('/api/v1/consultations').set(ORIGIN_HEADERS).send(booking()).expect(401);
      await request(app.getHttpServer()).get('/api/v1/consultations/mine').expect(401);
    });

    it('stores the request, notifies the student by SMS and the team by e-mail', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/consultations')
        .set(auth(student))
        .send(booking())
        .expect(201);
      const row = await prisma.supportRequest.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(row.kind).toBe('CONSULTATION');
      expect(row.userId).toBe(studentId);
      expect(row.name).toBe('نگار موسوی');
      expect(row.phone).toBe('989120010001');
      expect(row.subject).toBe('درخواست مشاوره با دکتر آرش کمالی — پایهٔ دوازدهم');
      expect(row.body).toBe('برنامهٔ هفتگی می‌خواهم.');
      expect(row.details).toMatchObject({ counselorId: 'c1', grade: 'دوازدهم', date: tomorrow, time: '17:30', format: 'online', quotedPrice: 450_000 });

      const logs = await prisma.notificationLog.findMany();
      expect(logs.map((l) => l.templateKey).sort()).toEqual(['consultation.received', 'consultation.requested']);
      const sms = logs.find((l) => l.templateKey === 'consultation.received')!;
      expect(sms.channel).toBe('SMS');
      expect(sms.recipient).toBe('989120010001');
      expect(sms.userId).toBe(studentId);
      const mail = logs.find((l) => l.templateKey === 'consultation.requested')!;
      expect(mail.channel).toBe('EMAIL');
      expect(mail.recipient).toBe(supportEmail);
      // The acknowledgement never carries the note or any personal data.
      expect(sms.body ?? '').not.toContain('برنامهٔ هفتگی');
      expect(await prisma.auditLog.count({ where: { action: 'consultation.requested', userId: studentId } })).toBe(1);
    });

    it('rejects malformed or past slots and unknown fields', async () => {
      await request(app.getHttpServer()).post('/api/v1/consultations').set(auth(student)).send({ ...booking(), date: '2020-01-01' }).expect(400);
      await request(app.getHttpServer()).post('/api/v1/consultations').set(auth(student)).send({ ...booking(), date: 'individual' }).expect(400);
      await request(app.getHttpServer()).post('/api/v1/consultations').set(auth(student)).send({ ...booking(), time: "5 o'clock" }).expect(400);
      await request(app.getHttpServer()).post('/api/v1/consultations').set(auth(student)).send({ ...booking(), format: 'carrier-pigeon' }).expect(400);
      await request(app.getHttpServer()).post('/api/v1/consultations').set(auth(student)).send({ ...booking(), price: 1 }).expect(400);
      expect(await prisma.supportRequest.count()).toBe(0);
    });

    it('caps the number of open requests per student', async () => {
      for (let i = 0; i < 3; i += 1) {
        await request(app.getHttpServer()).post('/api/v1/consultations').set(auth(student)).send(booking()).expect(201);
      }
      const fourth = await request(app.getHttpServer()).post('/api/v1/consultations').set(auth(student)).send(booking()).expect(400);
      expect(fourth.body.message).toContain('۳ درخواست');
      expect(await prisma.supportRequest.count()).toBe(3);
    });

    it('lists only the own requests', async () => {
      const created = await request(app.getHttpServer()).post('/api/v1/consultations').set(auth(student)).send(booking()).expect(201);
      await prisma.supportRequest.create({ data: { kind: 'CONSULTATION', name: 'دیگری', subject: 'غیرمرتبط', body: 'x'.repeat(12) } });
      const other = await loginStudent(app, captor, '989120010002', 'دانشجوی دیگر');
      const mine = await request(app.getHttpServer()).get('/api/v1/consultations/mine').set(auth(student)).expect(200);
      expect(mine.body.items.map((i: { id: string }) => i.id)).toEqual([created.body.id]);
      expect(mine.body.items[0]).toMatchObject({ status: 'NEW', reply: null, details: { counselorName: 'دکتر آرش کمالی' } });
      const theirs = await request(app.getHttpServer()).get('/api/v1/consultations/mine').set(auth(other)).expect(200);
      expect(theirs.body.items).toEqual([]);
    });
  });

  describe('admin triage', () => {
    let generalId: string;
    let consultationId: string;

    beforeEach(async () => {
      const g = await request(app.getHttpServer()).post('/api/v1/contact').set(ORIGIN_HEADERS).send(validContact()).expect(200);
      generalId = g.body.id;
      const c = await request(app.getHttpServer())
        .post('/api/v1/consultations')
        .set(auth(student))
        .send({
          counselorId: 'c1', counselorName: 'دکتر آرش کمالی', fieldId: 'exp', grade: 'دوازدهم',
          date: tomorrow, time: '17:30', format: 'inperson',
        })
        .expect(201);
      consultationId = c.body.id;
    });

    it('is restricted to administrators', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/contact').expect(401);
      await request(app.getHttpServer()).get('/api/v1/admin/contact').set(auth(student)).expect(403);
      await request(app.getHttpServer()).get('/api/v1/admin/contact').set(auth(editor)).expect(403);
      await request(app.getHttpServer()).patch(`/api/v1/admin/contact/${generalId}`).set(auth(editor)).send({ status: 'READ' }).expect(403);
    });

    it('lists every kind with the unread count and filters', async () => {
      const all = await request(app.getHttpServer()).get('/api/v1/admin/contact').set(auth(admin)).expect(200);
      expect(all.body.total).toBe(2);
      expect(all.body.newCount).toBe(2);
      expect(all.body.items.map((i: { kind: string }) => i.kind).sort()).toEqual(['CONSULTATION', 'GENERAL']);

      const onlyConsultations = await request(app.getHttpServer())
        .get('/api/v1/admin/contact?kind=CONSULTATION')
        .set(auth(admin))
        .expect(200);
      expect(onlyConsultations.body.items.map((i: { id: string }) => i.id)).toEqual([consultationId]);
      // newCount is the inbox total, independent of the active filter.
      expect(onlyConsultations.body.newCount).toBe(2);
      await request(app.getHttpServer()).get('/api/v1/admin/contact?kind=NOTEBOOK').set(auth(admin)).expect(400);
    });

    it('marks a message as being handled and records the audit entry', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/admin/contact/${generalId}`)
        .set(auth(admin))
        .send({ status: 'READ' })
        .expect(200);
      expect(res.body.status).toBe('READ');
      expect(res.body.readAt).toBeTruthy();
      const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'support.status_changed', entityId: generalId } });
      expect(audit.userId).not.toBeNull();
      const after = await request(app.getHttpServer()).get('/api/v1/admin/contact').set(auth(admin)).expect(200);
      expect(after.body.newCount).toBe(1);
    });

    it('requires a reply for «answered» and exposes it to the student with an SMS', async () => {
      const noReply = await request(app.getHttpServer())
        .patch(`/api/v1/admin/contact/${consultationId}`)
        .set(auth(admin))
        .send({ status: 'ANSWERED' })
        .expect(400);
      expect(noReply.body.message).toContain('متن پاسخ');

      const answered = await request(app.getHttpServer())
        .patch(`/api/v1/admin/contact/${consultationId}`)
        .set(auth(admin))
        .send({ status: 'ANSWERED', reply: 'جلسه برای سه‌شنبه ساعت ۱۷ تأیید شد.' })
        .expect(200);
      expect(answered.body.reply).toBe('جلسه برای سه‌شنبه ساعت ۱۷ تأیید شد.');

      const mine = await request(app.getHttpServer()).get('/api/v1/consultations/mine').set(auth(student)).expect(200);
      expect(mine.body.items[0]).toMatchObject({ id: consultationId, status: 'ANSWERED', reply: 'جلسه برای سه‌شنبه ساعت ۱۷ تأیید شد.' });

      const sms = await prisma.notificationLog.findMany({ where: { templateKey: 'consultation.answered' } });
      expect(sms).toHaveLength(1);
      expect(sms[0].recipient).toBe('989120010001');

      // Re-answering does not send a second SMS.
      await request(app.getHttpServer())
        .patch(`/api/v1/admin/contact/${consultationId}`)
        .set(auth(admin))
        .send({ status: 'ANSWERED', reply: 'ویرایش پاسخ' })
        .expect(200);
      expect(await prisma.notificationLog.count({ where: { templateKey: 'consultation.answered' } })).toBe(1);
      expect((await request(app.getHttpServer()).get('/api/v1/consultations/mine').set(auth(student)).expect(200)).body.items[0].reply).toBe('ویرایش پاسخ');
    });

    it('answers 404 for unknown requests and validates statuses', async () => {
      await request(app.getHttpServer()).patch('/api/v1/admin/contact/nope').set(auth(admin)).send({ status: 'READ' }).expect(404);
      await request(app.getHttpServer()).patch(`/api/v1/admin/contact/${generalId}`).set(auth(admin)).send({ status: 'DONE' }).expect(400);
      await request(app.getHttpServer()).get('/api/v1/admin/contact?limit=500').set(auth(admin)).expect(400);
    });

    it('counts the inbox on the dashboard overview', async () => {
      const overview = await request(app.getHttpServer()).get('/api/v1/admin/stats').set(auth(admin)).expect(200);
      expect(overview.body.support).toEqual({ byStatus: { NEW: 2 }, newCount: 2, open: 2 });
    });
  });
});
