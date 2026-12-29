import { Controller, Get, Header, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  CmsPageStatus,
  CourseStatus,
  SeminarStatus,
} from '../generated/prisma/enums.js';
import type { EnvironmentVariables } from '../config/env.validation.js';

/**
 * Phase 15: search-engine endpoints. robots.txt declares the crawl policy
 * and points at the sitemap; the sitemap lists every public URL with its
 * last-modified timestamp. Private areas (dashboard, admin, checkout,
 * payment) are disallowed — they sit behind auth and carry no public value.
 */
@Controller({ path: 'seo', version: '1' })
export class SeoController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  private get siteUrl(): string {
    return this.config.get('PUBLIC_SITE_URL', { infer: true }).replace(/\/+$/, '');
  }

  @Get('robots.txt')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  robots(): string {
    const lines = [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /#/admin',
      'Disallow: /#/dashboard',
      'Disallow: /#/checkout',
      'Disallow: /#/payment',
      'Disallow: /#/learn',
      '',
      `Sitemap: ${this.siteUrl}/api/v1/seo/sitemap.xml`,
      '',
    ];
    return lines.join('\n');
  }

  @Get('sitemap.xml')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  async sitemap(@Res({ passthrough: true }) res: Response): Promise<string> {
    const [courses, articles, seminars, pages] = await Promise.all([
      this.prisma.course.findMany({
        where: { status: CourseStatus.PUBLISHED },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: 500,
      }),
      this.prisma.article.findMany({
        where: { status: CmsPageStatus.PUBLISHED },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: 500,
      }),
      this.prisma.seminar.findMany({
        where: { status: SeminarStatus.PUBLISHED },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: 500,
      }),
      this.prisma.cmsPage.findMany({
        where: { status: CmsPageStatus.PUBLISHED },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: 200,
      }),
    ]);

    const staticRoutes: Array<[string, string]> = [
      ['', '1.0'],
      ['/konkur', '0.9'],
      ['/seminars', '0.9'],
      ['/courses', '0.9'],
      ['/articles', '0.7'],
      ['/files', '0.6'],
      ['/contact', '0.5'],
    ];

    const base = this.siteUrl;
    const entries: string[] = [];
    const now = new Date();

    const entry = (path: string, priority: string, modified: Date) =>
      `  <url><loc>${base}/#${path}</loc><lastmod>${modified.toISOString()}</lastmod><changefreq>weekly</changefreq><priority>${priority}</priority></url>`;

    for (const [path, priority] of staticRoutes) {
      entries.push(entry(path, priority, now));
    }
    for (const course of courses) {
      entries.push(entry(`/courses/${course.slug}`, '0.8', course.updatedAt));
    }
    for (const article of articles) {
      entries.push(entry(`/articles/${article.slug}`, '0.7', article.updatedAt));
    }
    for (const seminar of seminars) {
      entries.push(entry(`/seminars/${seminar.slug}`, '0.8', seminar.updatedAt));
    }
    for (const page of pages) {
      entries.push(entry(`/p/${page.slug}`, '0.6', page.updatedAt));
    }

    res.setHeader('Cache-Control', 'public, max-age=3600');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;
  }
}
