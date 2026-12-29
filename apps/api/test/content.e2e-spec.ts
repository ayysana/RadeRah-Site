import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { rm } from 'node:fs/promises';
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

const PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]);

async function wipe(prisma: PrismaService) {
  await prisma.supportRequest.deleteMany({});
  await prisma.notificationLog.deleteMany({});
  await prisma.otpRequest.deleteMany({});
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
  await prisma.session.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.user.deleteMany({});
}

describe('Educational files & articles (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let admin: AuthSession;
  let editor: AuthSession;
  let student: AuthSession;
  let fileCategoryId: string;
  let articleCategoryId: string;
  const storageDir = `/tmp/raderah-content-e2e-${Date.now()}`;

  beforeAll(async () => {
    process.env.STORAGE_DRIVER = 'local';
    process.env.STORAGE_LOCAL_DIR = storageDir;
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
    await wipe(prisma);
    await rm(storageDir, { recursive: true, force: true });
    await app.close();
  });

  beforeEach(async () => {
    await wipe(prisma);
    captor.delivered.length = 0;
    admin = await createStaffAndLogin(app, prisma, 'ADMIN', 'content-admin');
    editor = await createStaffAndLogin(app, prisma, 'EDITOR', 'content-editor');
    const phone = `989${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    student = await loginStudent(app, captor, phone);

    const fileCategory = await request(app.getHttpServer())
      .post('/api/v1/admin/content/categories')
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .send({ kind: 'FILE', name: 'جزوه‌های درسی' })
      .expect(201);
    fileCategoryId = fileCategory.body.id;

    const articleCategory = await request(app.getHttpServer())
      .post('/api/v1/admin/content/categories')
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .send({ kind: 'ARTICLE', name: 'راهنمای مطالعه' })
      .expect(201);
    articleCategoryId = articleCategory.body.id;
  });

  function uploadFile(
    fields: Record<string, string>,
    buffer: Buffer = PDF,
    filename = 'jozve.pdf',
    contentType = 'application/pdf',
  ): ReturnType<ReturnType<typeof request>['post']> {
    let req: ReturnType<ReturnType<typeof request>['post']> = request(
      app.getHttpServer(),
    )
      .post('/api/v1/admin/files')
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf);
    for (const [key, value] of Object.entries(fields)) {
      req = req.field(key, value);
    }
    return req.attach('file', buffer, { filename, contentType });
  }

  it('uploads, publishes and serves an educational file through a signed link', async () => {
    const uploaded = await uploadFile({
      title: 'جزوهٔ ریاضی دوازدهم',
      subject: 'ریاضی',
      categoryId: fileCategoryId,
      access: 'PUBLIC',
    }).expect(201);
    expect(uploaded.body.status).toBe('DRAFT');
    expect(uploaded.body.originalName).toBe('jozve.pdf');
    expect(uploaded.body.sizeBytes).toBe(PDF.length);
    expect(uploaded.body.storageKey).toBeTruthy();

    const beforePublish = await request(app.getHttpServer())
      .get('/api/v1/files')
      .expect(200);
    expect(beforePublish.body.total).toBe(0);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/files/${uploaded.body.id}/publish`)
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .expect(200);

    const list = await request(app.getHttpServer())
      .get('/api/v1/files')
      .expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].title).toBe('جزوهٔ ریاضی دوازدهم');
    expect(list.body.items[0].canDownload).toBe(true);
    expect(list.body.items[0].storageKey).toBeUndefined();

    const link = await request(app.getHttpServer())
      .post(`/api/v1/files/${uploaded.body.id}/download-link`)
      .set('Origin', ORIGIN)
      .expect(200);
    expect(link.body.url).toContain('/api/v1/files/local-download?');
    expect(link.body.fileName).toBe('jozve.pdf');

    const download = await request(app.getHttpServer())
      .get(link.body.url)
      .expect(200);
    expect(download.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(download.body).equals(PDF)).toBe(true);

    // Tampered signature is rejected. (Corrupt the sig deterministically —
    // rewriting the URL's last char could leave it unchanged when that hex
    // digit already is '0', which made this assertion flaky.)
    await request(app.getHttpServer())
      .get(link.body.url.replace('sig=', 'sig=0'))
      .expect(403);
  });

  it('rejects a file whose content does not match its extension', async () => {
    const res = await uploadFile(
      { title: 'فایل جعلی' },
      PNG,
      'fake.pdf',
      'application/pdf',
    ).expect(400);
    expect(res.body.message).toContain('هم‌خوانی');
  });

  it('restricts ENROLLED files to enrolled students', async () => {
    const course = await request(app.getHttpServer())
      .post('/api/v1/admin/courses')
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .send({
        title: 'دورهٔ ریاضی',
        description: 'دوره برای آزمون فایل',
        field: 'MATH',
        price: 0,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/admin/courses/${course.body.id}/publish`)
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .expect(200);

    const uploaded = await uploadFile({
      title: 'جزوهٔ ویژهٔ دوره',
      courseId: course.body.id,
      access: 'ENROLLED',
      status: 'PUBLISHED',
    }).expect(201);

    // Guest and unenrolled student are denied.
    await request(app.getHttpServer())
      .post(`/api/v1/files/${uploaded.body.id}/download-link`)
      .set('Origin', ORIGIN)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/files/${uploaded.body.id}/download-link`)
      .set('Origin', ORIGIN)
      .set('Cookie', student.cookie)
      .set('X-CSRF-Token', student.csrf)
      .expect(403);

    const before = await request(app.getHttpServer())
      .get(`/api/v1/files/${uploaded.body.id}`)
      .set('Cookie', student.cookie)
      .expect(200);
    expect(before.body.canDownload).toBe(false);

    // Enroll (free course) and retry.
    await request(app.getHttpServer())
      .post('/api/v1/enrollments')
      .set('Origin', ORIGIN)
      .set('Cookie', student.cookie)
      .set('X-CSRF-Token', student.csrf)
      .send({ courseId: course.body.id })
      .expect(201);

    const after = await request(app.getHttpServer())
      .get(`/api/v1/files/${uploaded.body.id}`)
      .set('Cookie', student.cookie)
      .expect(200);
    expect(after.body.canDownload).toBe(true);

    await request(app.getHttpServer())
      .post(`/api/v1/files/${uploaded.body.id}/download-link`)
      .set('Origin', ORIGIN)
      .set('Cookie', student.cookie)
      .set('X-CSRF-Token', student.csrf)
      .expect(200);
  });

  it('creates, sanitizes, publishes and reads articles with related content', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/admin/articles')
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .send({
        title: 'چطور برای کنکور برنامه‌ریزی کنیم؟',
        excerpt: 'راهنمای گام‌به‌گام برنامه‌ریزی',
        content:
          '<h2>مقدمه</h2><p>متن مقاله</p><script>alert(1)</script><p onclick="x()">پایان</p>',
        categoryId: articleCategoryId,
        tags: ['کنکور', 'برنامه‌ریزی', 'کنکور'],
        seoTitle: 'برنامه‌ریزی کنکور',
        seoDescription: 'توضیح سئو',
        status: 'PUBLISHED',
      })
      .expect(201);
    expect(created.body.content).not.toContain('script');
    expect(created.body.content).not.toContain('onclick');
    expect(created.body.content).toContain('<h2>مقدمه</h2>');
    expect(created.body.tags).toEqual(['کنکور', 'برنامه‌ریزی']);
    expect(created.body.seoTitle).toBe('برنامه‌ریزی کنکور');

    const second = await request(app.getHttpServer())
      .post('/api/v1/admin/articles')
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .send({
        title: 'مقالهٔ دوم',
        content: '<p>متن دوم</p>',
        categoryId: articleCategoryId,
        status: 'PUBLISHED',
      })
      .expect(201);
    expect(second.body.slug).toBeTruthy();

    const list = await request(app.getHttpServer())
      .get('/api/v1/articles')
      .expect(200);
    expect(list.body.total).toBe(2);
    expect(list.body.items[0].content).toBeUndefined();

    const byTag = await request(app.getHttpServer())
      .get('/api/v1/articles')
      .query({ tag: 'کنکور' })
      .expect(200);
    expect(byTag.body.total).toBe(1);

    const byCategory = await request(app.getHttpServer())
      .get('/api/v1/articles')
      .query({ category: 'راهنمای-مطالعه' })
      .expect(200);
    expect(byCategory.body.total).toBe(2);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/articles/${created.body.slug}`)
      .expect(200);
    expect(detail.body.content).toContain('<p>متن مقاله</p>');
    expect(detail.body.related).toHaveLength(1);
    expect(detail.body.viewCount).toBe(1);

    // Drafts are hidden from the public endpoint.
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/articles/${second.body.id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .send({ status: 'DRAFT' })
      .expect(200);
    const afterDraft = await request(app.getHttpServer())
      .get('/api/v1/articles')
      .expect(200);
    expect(afterDraft.body.total).toBe(1);
  });

  it('enforces RBAC on content administration', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/articles')
      .set('Cookie', student.cookie)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/admin/files')
      .set('Cookie', student.cookie)
      .expect(403);
    await request(app.getHttpServer()).get('/api/v1/admin/articles').expect(401);

    const article = await request(app.getHttpServer())
      .post('/api/v1/admin/articles')
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .send({ title: 'مقالهٔ آزمایشی', content: '<p>x</p>' })
      .expect(201);

    // Editors cannot delete (ADMIN only).
    await request(app.getHttpServer())
      .delete(`/api/v1/admin/articles/${article.body.id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/admin/articles/${article.body.id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);
  });

  it('uploads article images and serves them', async () => {
    const uploaded = await request(app.getHttpServer())
      .post('/api/v1/admin/articles/images')
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .attach('image', PNG, { filename: 'cover.png', contentType: 'image/png' })
      .expect(201);
    expect(uploaded.body.url).toContain('/api/v1/content/image?key=');

    const image = await request(app.getHttpServer())
      .get(uploaded.body.url)
      .expect(200);
    expect(image.headers['content-type']).toContain('image/png');
    expect(Buffer.from(image.body).equals(PNG)).toBe(true);

    await request(app.getHttpServer())
      .post('/api/v1/admin/articles/images')
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .attach('image', PDF, { filename: 'cover.pdf', contentType: 'application/pdf' })
      .expect(400);
  });

  it('lists public content categories and protects deletion', async () => {
    const publicList = await request(app.getHttpServer())
      .get('/api/v1/content/categories')
      .expect(200);
    const fileGroup = publicList.body.groups.find(
      (group: { kind: string }) => group.kind === 'FILE',
    );
    expect(fileGroup.categories.some((c: { id: string }) => c.id === fileCategoryId)).toBe(true);

    await request(app.getHttpServer())
      .delete(`/api/v1/admin/content/categories/${fileCategoryId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .expect(403);
    await request(app.getHttpServer())
      .delete(`/api/v1/admin/content/categories/${fileCategoryId}`)
      .set('Origin', ORIGIN)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);
  });
});
