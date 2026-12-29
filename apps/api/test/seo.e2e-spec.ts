import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

/** Phase 15: public crawl endpoints must list real URLs and guard private areas. */
describe('SEO endpoints (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.seminar.deleteMany({});
    await prisma.article.deleteMany({});
    await prisma.course.deleteMany({});
    await prisma.cmsPage.deleteMany({});
    await app.close();
  });

  it('serves robots.txt that disallows private areas and points at the sitemap', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/seo/robots.txt')
      .expect(200)
      .expect('Content-Type', /text\/plain/);
    const text: string = res.text;
    expect(text).toContain('User-agent: *');
    expect(text).toContain('Disallow: /#/admin');
    expect(text).toContain('Disallow: /#/dashboard');
    expect(text).toContain('Disallow: /#/checkout');
    expect(text).toContain('Sitemap: ');
    expect(text).toContain('/api/v1/seo/sitemap.xml');
  });

  it('builds the sitemap from real published content only', async () => {
    await prisma.course.create({
      data: { slug: 'seo-course', title: 'دورهٔ سئو', description: 'تست', field: 'EXP', status: 'PUBLISHED' },
    });
    await prisma.course.create({
      data: { slug: 'seo-draft', title: 'دورهٔ پیش‌نویس', description: 'تست', field: 'MATH', status: 'DRAFT' },
    });
    await prisma.cmsPage.create({
      data: { slug: 'seo-page', title: 'صفحهٔ سئو', blocks: [], status: 'PUBLISHED', publishedAt: new Date() },
    });

    const res = await request(app.getHttpServer())
      .get('/api/v1/seo/sitemap.xml')
      .expect(200)
      .expect('Content-Type', /application\/xml/);
    const xml: string = res.text;
    expect(xml).toContain('<urlset');
    expect(xml).toContain('/#/courses/seo-course</loc>');
    expect(xml).toContain('/#/p/seo-page</loc>');
    expect(xml).toContain('/#/konkur</loc>');
    // Drafts never leak.
    expect(xml).not.toContain('seo-draft');
    // Private areas never appear.
    expect(xml).not.toContain('/#/admin');
    expect(xml).not.toContain('/#/dashboard');
  });
});
