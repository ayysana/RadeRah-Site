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

describe('Courses, categories, enrollment & learning (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let admin: AuthSession;
  let editor: AuthSession;
  let student: AuthSession;
  let studentPhone: string;
  let categoryId: string;
  let childCategoryId: string;
  let courseId: string;
  let freeCourseId: string;
  let lessonId: string;
  let paidLessonId: string;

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
  });

  afterAll(async () => {
    await prisma.otpRequest.deleteMany({});
    await prisma.notification.deleteMany({});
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
    await app.close();
  });

  beforeEach(async () => {
    await prisma.otpRequest.deleteMany({});
    await prisma.notification.deleteMany({});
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
    captor.delivered.length = 0;

    admin = await createStaffAndLogin(app, prisma, 'ADMIN', 'catalog-admin');
    editor = await createStaffAndLogin(app, prisma, 'EDITOR', 'catalog-editor');
    studentPhone = `989${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    student = await loginStudent(app, captor, studentPhone);

    const parent = await request(app.getHttpServer())
      .post('/api/v1/admin/categories')
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ name: 'دوره‌های کنکور', order: 0 })
      .expect(201);
    categoryId = parent.body.id;
    const child = await request(app.getHttpServer())
      .post('/api/v1/admin/categories')
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ name: 'رشتهٔ تجربی', parentId: categoryId, order: 1 })
      .expect(201);
    childCategoryId = child.body.id;

    const created = await request(app.getHttpServer())
      .post('/api/v1/admin/courses')
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .send({
        title: 'دورهٔ جامع تجربی',
        description: 'دورهٔ کامل برای داوطلبان تجربی',
        field: 'EXP',
        categoryId: childCategoryId,
        teacherName: 'دکتر آزمایشی',
        price: 250000,
        durationHours: 40,
        sections: [
          {
            title: 'زیست‌شناسی',
            lessons: [
              { title: 'درس رایگان', durationMinutes: 30, isFreePreview: true },
              { title: 'درس پرداختی', durationMinutes: 45 },
            ],
          },
        ],
      })
      .expect(201);
    courseId = created.body.id;
    lessonId = created.body.sections[0].lessons[0].id;
    paidLessonId = created.body.sections[0].lessons[1].id;

    const free = await request(app.getHttpServer())
      .post('/api/v1/admin/courses')
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .send({
        title: 'دورهٔ رایگان',
        description: 'دورهٔ رایگان آزمایشی',
        field: 'MATH',
        price: 0,
        sections: [
          { title: 'مقدمه', lessons: [{ title: 'درس اول', durationMinutes: 20 }] },
        ],
      })
      .expect(201);
    freeCourseId = free.body.id;
  });

  it('creates a category tree and enforces admin-only category management', async () => {
    const tree = await request(app.getHttpServer())
      .get('/api/v1/categories')
      .expect(200);
    expect(tree.body.categories).toHaveLength(1);
    expect(tree.body.categories[0].children).toHaveLength(1);
    expect(tree.body.categories[0].children[0].name).toBe('رشتهٔ تجربی');

    // editors cannot manage categories
    await request(app.getHttpServer())
      .post('/api/v1/admin/categories')
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .send({ name: 'دستهٔ غیرمجاز' })
      .expect(403);

    // students cannot manage courses
    await request(app.getHttpServer())
      .post('/api/v1/admin/courses')
      .set('Origin', ORIGIN)
      .set('Cookie', student.cookie)
      .set('X-CSRF-Token', student.csrf)
      .send({
        title: 'دورهٔ غیرمجاز',
        description: 'x',
        field: 'EXP',
        price: 0,
      })
      .expect(403);
  });

  it('hides draft courses from the public catalog and exposes published ones', async () => {
    const before = await request(app.getHttpServer())
      .get('/api/v1/courses')
      .expect(200);
    expect(before.body.total).toBe(0);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/courses/${courseId}/publish`)
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .expect(200);

    const after = await request(app.getHttpServer())
      .get('/api/v1/courses?field=EXP')
      .expect(200);
    expect(after.body.total).toBe(1);
    expect(after.body.items[0].title).toBe('دورهٔ جامع تجربی');
    expect(after.body.items[0].field).toBe('exp');
    expect(after.body.items[0].lessonCount).toBe(2);
  });

  it('locks non-preview lessons for guests and allows free preview', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/admin/courses/${courseId}/publish`)
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .expect(200);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}`)
      .expect(200);
    expect(detail.body.enrolled).toBe(false);
    expect(detail.body.sections[0].lessons[0].locked).toBe(false);
    expect(detail.body.sections[0].lessons[1].locked).toBe(true);

    await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${lessonId}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${paidLessonId}`)
      .expect(403);
  });

  it('enrolls a student in a free course and tracks progress', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/admin/courses/${freeCourseId}/publish`)
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set('Origin', ORIGIN)
      .set('Cookie', student.cookie)
      .set('X-CSRF-Token', student.csrf)
      .send({ courseId: freeCourseId })
      .expect(201);

    const mine = await request(app.getHttpServer())
      .get('/api/v1/enrollments/me')
      .set('Cookie', student.cookie)
      .expect(200);
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0].progress.percent).toBe(0);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/enrollments/me/${freeCourseId}`)
      .set('Cookie', student.cookie)
      .expect(200);
    const freeLessonId = detail.body.sections[0].lessons[0].id;

    await request(app.getHttpServer())
      .post(`/api/v1/enrollments/${freeCourseId}/progress`)
      .set('Origin', ORIGIN)
      .set('Cookie', student.cookie)
      .set('X-CSRF-Token', student.csrf)
      .send({ lessonId: freeLessonId, completed: true, watchedSeconds: 1200 })
      .expect(200);

    const after = await request(app.getHttpServer())
      .get(`/api/v1/enrollments/me/${freeCourseId}`)
      .set('Cookie', student.cookie)
      .expect(200);
    expect(after.body.progress.percent).toBe(100);
    expect(after.body.sections[0].lessons[0].completed).toBe(true);
  });

  it('refuses self-enrollment in a paid course without payment', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/admin/courses/${courseId}/publish`)
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .expect(200);

    const res = await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set('Origin', ORIGIN)
      .set('Cookie', student.cookie)
      .set('X-CSRF-Token', student.csrf)
      .send({ courseId })
      .expect(400);
    expect(res.body.message).toContain('پرداختی');
  });

  it('lets an admin enroll a student and revoke access', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/admin/courses/${courseId}/publish`)
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .expect(200);

    const enrolled = await request(app.getHttpServer())
      .post('/api/v1/admin/enrollments')
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ userId: student.userId, courseId })
      .expect(201);
    expect(enrolled.body.status).toBe('ACTIVE');

    const lesson = await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${paidLessonId}`)
      .set('Cookie', student.cookie)
      .expect(200);
    expect(lesson.body.canTrackProgress).toBe(true);

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/enrollments/${enrolled.body.id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ status: 'REVOKED' })
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}/lessons/${paidLessonId}`)
      .set('Cookie', student.cookie)
      .expect(403);
  });

  it('requires enrollment before submitting a review and supports moderation', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/admin/courses/${courseId}/publish`)
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/courses/${courseId}/reviews`)
      .set('Origin', ORIGIN)
      .set('Cookie', student.cookie)
      .set('X-CSRF-Token', student.csrf)
      .send({ rating: 5, comment: 'عالی بود' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/admin/enrollments')
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ userId: student.userId, courseId })
      .expect(201);

    const review = await request(app.getHttpServer())
      .post(`/api/v1/courses/${courseId}/reviews`)
      .set('Origin', ORIGIN)
      .set('Cookie', student.cookie)
      .set('X-CSRF-Token', student.csrf)
      .send({ rating: 5, comment: 'عالی بود' })
      .expect(201);

    const beforeModeration = await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}`)
      .expect(200);
    expect(beforeModeration.body.reviews).toHaveLength(0);

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/reviews/${review.body.id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .send({ approved: true })
      .expect(200);

    const afterModeration = await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}`)
      .expect(200);
    expect(afterModeration.body.reviews).toHaveLength(1);
    expect(afterModeration.body.rating.avg).toBe(5);
  });

  it('archives courses and blocks deletion while enrollments exist', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/enrollments')
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ userId: student.userId, courseId })
      .expect(201);

    await request(app.getHttpServer())
      .delete(`/api/v1/admin/courses/${courseId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .expect(409);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/courses/${courseId}/archive`)
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/courses/${courseId}`)
      .expect(404);
  });

  it('rejects unauthenticated access to the student dashboard endpoints', async () => {
    await request(app.getHttpServer()).get('/api/v1/enrollments/me').expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set('Origin', ORIGIN)
      .send({ courseId: freeCourseId })
      .expect(401);
  });
});
