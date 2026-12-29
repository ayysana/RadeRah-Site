import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OTP_SENDER } from '../src/auth/otp-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SpotplayerClient } from '../src/spotplayer/spotplayer.client.js';
import {
  createStaffAndLogin,
  loginStudent,
  ORIGIN,
  OtpCaptor,
  type AuthSession,
} from './helpers.js';

class FakeSpotplayerClient {
  enabled = true;
  createCalls = 0;
  updateCalls = 0;
  failNextCreate = false;

  isEnabled(): boolean {
    return this.enabled;
  }

  isConfigured(): boolean {
    return this.enabled;
  }

  async createLicense() {
    this.createCalls += 1;
    if (this.failNextCreate) {
      this.failNextCreate = false;
      throw new Error('simulated SpotPlayer outage');
    }
    return {
      _id: `sp-lic-${this.createCalls}`,
      key: `sp-key-${this.createCalls}`,
      url: `/course/${this.createCalls}/`,
    };
  }

  lastUpdatePayload: Record<string, unknown> | null = null;

  async updateLicense(_licenseId: string, payload: Record<string, unknown>) {
    this.updateCalls += 1;
    this.lastUpdatePayload = payload;
    return { ok: true };
  }

  async getCourse(courseId: string) {
    return { _id: courseId, name: 'SpotPlayer Course' };
  }
}

async function wipe(prisma: PrismaService) {
  await prisma.supportRequest.deleteMany({});
  await prisma.notificationLog.deleteMany({});
  await prisma.otpRequest.deleteMany({});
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

describe('SpotPlayer video licenses (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let fake: FakeSpotplayerClient;
  let admin: AuthSession;
  let editor: AuthSession;
  let student: AuthSession;
  let courseId: string;
  let lessonId: string;
  let freeLessonId: string;

  beforeAll(async () => {
    captor = new OtpCaptor();
    fake = new FakeSpotplayerClient();
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OTP_SENDER)
      .useValue(captor)
      .overrideProvider(SpotplayerClient)
      .useValue(fake)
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
    fake.enabled = true;
    fake.createCalls = 0;
    fake.updateCalls = 0;
    fake.lastUpdatePayload = null;
    fake.failNextCreate = false;

    admin = await createStaffAndLogin(app, prisma, 'ADMIN', 'sp-admin');
    editor = await createStaffAndLogin(app, prisma, 'EDITOR', 'sp-editor');
    const phone = `989${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    student = await loginStudent(app, captor, phone);

    const created = await request(app.getHttpServer())
      .post('/api/v1/admin/courses')
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .send({
        title: 'دورهٔ ویدیویی اسپات‌پلیر',
        description: 'دوره برای آزمون لایسنس ویدیو',
        field: 'EXP',
        price: 0,
        spotplayerCourseId: 'sp-course-1',
        sections: [
          {
            title: 'فصل اول',
            lessons: [
              {
                title: 'درس رایگان',
                durationMinutes: 10,
                isFreePreview: true,
                spotplayerLessonKey: 'sp-item-free',
              },
              {
                title: 'درس اصلی',
                durationMinutes: 20,
                spotplayerLessonKey: 'sp-item-1',
              },
            ],
          },
        ],
      })
      .expect(201);
    courseId = created.body.id;
    lessonId = created.body.sections[0].lessons[1].id;
    freeLessonId = created.body.sections[0].lessons[0].id;

    await request(app.getHttpServer())
      .post(`/api/v1/admin/courses/${courseId}/publish`)
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .expect(200);
  });

  it('denies video access without enrollment', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${lessonId}/player`)
      .set('Cookie', student.cookie)
      .expect(403);
    expect(fake.createCalls).toBe(0);
  });

  it('issues a student-specific license after enrollment and reuses it', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set('Origin', ORIGIN)
      .set('Cookie', student.cookie)
      .set('X-CSRF-Token', student.csrf)
      .send({ courseId })
      .expect(201);

    const first = await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${lessonId}/player`)
      .set('Cookie', student.cookie)
      .expect(200);

    expect(first.body.licenseKey).toBe('sp-key-1');
    expect(first.body.spotplayerCourseId).toBe('sp-course-1');
    expect(first.body.spotplayerItemId).toBe('sp-item-1');
    expect(first.body.player.scriptUrl).toContain('app.spotplayer.ir');
    expect(first.body.player.cookieUrl).toBe('/api/v1/spotplayer/cookie');

    const second = await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${lessonId}/player`)
      .set('Cookie', student.cookie)
      .expect(200);
    expect(second.body.licenseKey).toBe('sp-key-1');
    expect(fake.createCalls).toBe(1);
  });

  it('allows free-preview lessons without enrollment', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${freeLessonId}/player`)
      .set('Cookie', student.cookie)
      .expect(200);
    expect(res.body.spotplayerItemId).toBe('sp-item-free');
  });

  it('lists licenses for admins without exposing the raw key, and revokes them', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/enrollments')
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ userId: student.userId, courseId })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${lessonId}/player`)
      .set('Cookie', student.cookie)
      .expect(200);

    const list = await request(app.getHttpServer())
      .get('/api/v1/admin/spotplayer/licenses')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].status).toBe('ACTIVE');
    expect(list.body.items[0].licenseKeyEnc).toBeUndefined();
    expect(list.body.items[0].user.phone).toBeTruthy();

    const licenseId = list.body.items[0].id;
    const revoked = await request(app.getHttpServer())
      .post(`/api/v1/admin/spotplayer/licenses/${licenseId}/revoke`)
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);
    expect(revoked.body.status).toBe('REVOKED');
    expect(fake.updateCalls).toBe(1);

    await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${lessonId}/player`)
      .set('Cookie', student.cookie)
      .expect(403);
  });

  it('revokes the video license together with the enrollment and never sends an out-of-range p0', async () => {
    const enrolled = await request(app.getHttpServer())
      .post('/api/v1/admin/enrollments')
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ userId: student.userId, courseId })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${lessonId}/player`)
      .set('Cookie', student.cookie)
      .expect(200);
    const issued = await prisma.spotPlayerLicense.findFirstOrThrow({
      where: { userId: student.userId, courseId },
    });
    expect(issued.status).toBe('ACTIVE');
    expect(fake.lastUpdatePayload).toBeNull();

    // Revoking the enrollment must end the license as well…
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/enrollments/${enrolled.body.id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ status: 'REVOKED' })
      .expect(200);

    const revoked = await prisma.spotPlayerLicense.findUniqueOrThrow({
      where: { id: issued.id },
    });
    expect(revoked.status).toBe('REVOKED');
    expect(revoked.revokedAt).toBeTruthy();

    // …on the SpotPlayer side too, using only the documented 0-able slots
    // (p1..p6). p0 ("all devices") is documented as 1-99 and is omitted.
    expect(fake.updateCalls).toBe(1);
    expect(fake.lastUpdatePayload).toMatchObject({
      device: { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, p6: 0 },
    });
    expect(fake.lastUpdatePayload!.device).not.toHaveProperty('p0');

    // A second revoke (already revoked) is a no-op on the provider.
    const list = await request(app.getHttpServer())
      .get('/api/v1/admin/spotplayer/licenses')
      .set('Cookie', admin.cookie)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/spotplayer/licenses/${list.body.items[0].id}/revoke`)
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);
    expect(fake.updateCalls).toBe(1);
  });

  it('denies access once the license expires', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/enrollments')
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ userId: student.userId, courseId })
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${lessonId}/player`)
      .set('Cookie', student.cookie)
      .expect(200);

    await prisma.spotPlayerLicense.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${lessonId}/player`)
      .set('Cookie', student.cookie)
      .expect(403);

    const license = await prisma.spotPlayerLicense.findFirstOrThrow();
    expect(license.status).toBe('EXPIRED');
  });

  it('reports a clear error when SpotPlayer issuance fails', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/enrollments')
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ userId: student.userId, courseId })
      .expect(201);

    fake.failNextCreate = true;
    const res = await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${lessonId}/player`)
      .set('Cookie', student.cookie)
      .expect(502);
    expect(res.body.message).toContain('لایسنس');

    // A retry succeeds and replaces the failed row.
    const retry = await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${lessonId}/player`)
      .set('Cookie', student.cookie)
      .expect(200);
    expect(retry.body.licenseKey).toBe('sp-key-2');
  });

  it('blocks editors from admin license endpoints', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/spotplayer/licenses')
      .set('Cookie', editor.cookie)
      .expect(403);
  });

  it('syncs the SpotPlayer browser cookie through the official flow', async () => {
    const expiry = (Date.now() + 3600_000).toString(16).padStart(12, '0');
    const cookieValue = `${'a'.repeat(24)}${expiry}${'b'.repeat(72)}`;
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(null, {
        status: 200,
        headers: { 'set-cookie': `X=${cookieValue}; Path=/; HttpOnly` },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await request(app.getHttpServer())
      .get('/api/v1/spotplayer/cookie')
      .expect(200);
    const setCookie = (res.headers['set-cookie'] as unknown as string[]) ?? [];
    expect(setCookie.some((c) => c.startsWith(`X=${cookieValue}`))).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // A still-fresh cookie is returned without another round-trip.
    const fresh = await request(app.getHttpServer())
      .get('/api/v1/spotplayer/cookie')
      .set('Cookie', `X=${cookieValue}`)
      .expect(200);
    expect(fresh.headers['set-cookie']).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});

describe('SpotPlayer when disabled (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let fake: FakeSpotplayerClient;
  let editor: AuthSession;
  let student: AuthSession;
  let courseId: string;
  let lessonId: string;

  beforeAll(async () => {
    captor = new OtpCaptor();
    fake = new FakeSpotplayerClient();
    fake.enabled = false;
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OTP_SENDER)
      .useValue(captor)
      .overrideProvider(SpotplayerClient)
      .useValue(fake)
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

  it('answers 503 with a clear message instead of faking playback', async () => {
    await wipe(prisma);
    editor = await createStaffAndLogin(app, prisma, 'EDITOR', 'sp-off-editor');
    const phone = `989${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    student = await loginStudent(app, captor, phone);

    const created = await request(app.getHttpServer())
      .post('/api/v1/admin/courses')
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .send({
        title: 'دورهٔ بدون اسپات‌پلیر',
        description: 'دوره برای آزمون حالت غیرفعال',
        field: 'MATH',
        price: 0,
        spotplayerCourseId: 'sp-course-off',
        sections: [
          {
            title: 'فصل',
            lessons: [
              {
                title: 'درس',
                isFreePreview: true,
                spotplayerLessonKey: 'sp-item-off',
              },
            ],
          },
        ],
      })
      .expect(201);
    courseId = created.body.id;
    lessonId = created.body.sections[0].lessons[0].id;
    await request(app.getHttpServer())
      .post(`/api/v1/admin/courses/${courseId}/publish`)
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .expect(200);

    const res = await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${lessonId}/player`)
      .set('Cookie', student.cookie)
      .expect(503);
    expect(res.body.message).toContain('پیکربندی نشده');
  });
});
