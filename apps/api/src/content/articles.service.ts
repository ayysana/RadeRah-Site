import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { paginate, pageOptions } from '../common/pagination.js';
import { slugify, uniqueSlug } from '../common/slug.js';
import { sanitizeHtml } from '../common/sanitize.js';
import {
  IMAGE_FILE_TYPES,
  sanitizeFileName,
  validateUploadedFile,
  type UploadedFileLike,
} from '../common/file-signature.js';
import { StorageService } from '../storage/storage.service.js';
import { ContentStatus } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type {
  CreateArticleDto,
  QueryAdminArticlesDto,
  QueryArticlesDto,
  UpdateArticleDto,
} from './dto/content.dto.js';

const ARTICLE_LIST_INCLUDE = {
  category: { select: { id: true, slug: true, name: true } },
  author: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.ArticleInclude;

type ArticleWithRelations = Prisma.ArticleGetPayload<{
  include: typeof ARTICLE_LIST_INCLUDE;
}>;

@Injectable()
export class ArticlesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  /* ============================== public ============================== */

  async listPublic(query: QueryArticlesDto) {
    const options = pageOptions(query.page, query.limit);
    const where = await this.publicWhere(query);
    const [total, articles] = await Promise.all([
      this.prisma.article.count({ where }),
      this.prisma.article.findMany({
        where,
        orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
        skip: options.skip,
        take: options.take,
        include: ARTICLE_LIST_INCLUDE,
      }),
    ]);
    return paginate(
      articles.map((article) => this.serialize(article, false)),
      total,
      options,
    );
  }

  async getPublic(slug: string) {
    const article = await this.prisma.article.findFirst({
      where: { slug, status: ContentStatus.PUBLISHED },
      include: ARTICLE_LIST_INCLUDE,
    });
    if (!article) throw new NotFoundException('Article not found.');

    await this.prisma.article.update({
      where: { id: article.id },
      data: { viewCount: { increment: 1 } },
    });

    const relatedWhere: Prisma.ArticleWhereInput = {
      status: ContentStatus.PUBLISHED,
      id: { not: article.id },
      OR: [
        ...(article.categoryId ? [{ categoryId: article.categoryId }] : []),
        ...(article.tags.length > 0 ? [{ tags: { hasSome: article.tags } }] : []),
      ],
    };
    const related =
      relatedWhere.OR && relatedWhere.OR.length > 0
        ? await this.prisma.article.findMany({
            where: relatedWhere,
            orderBy: { publishedAt: 'desc' },
            take: 3,
            include: ARTICLE_LIST_INCLUDE,
          })
        : [];

    return {
      ...this.serialize(article, true),
      viewCount: article.viewCount + 1,
      related: related.map((item) => this.serialize(item, false)),
    };
  }

  /* ============================== admin ============================== */

  async adminList(query: QueryAdminArticlesDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.ArticleWhereInput = {};
    if (
      query.status &&
      Object.values(ContentStatus).includes(query.status as ContentStatus)
    ) {
      where.status = query.status as ContentStatus;
    }
    if (query.category) {
      const category = await this.prisma.contentCategory.findFirst({
        where: {
          kind: 'ARTICLE',
          OR: [{ id: query.category }, { slug: query.category }],
        },
        select: { id: true },
      });
      if (category) where.categoryId = category.id;
    }
    if (query.tag?.trim()) where.tags = { has: query.tag.trim() };
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { excerpt: { contains: search, mode: 'insensitive' } },
        { slug: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [total, articles] = await Promise.all([
      this.prisma.article.count({ where }),
      this.prisma.article.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: options.skip,
        take: options.take,
        include: ARTICLE_LIST_INCLUDE,
      }),
    ]);
    return paginate(
      articles.map((article) => this.serialize(article, false)),
      total,
      options,
    );
  }

  async adminGet(id: string) {
    const article = await this.prisma.article.findUnique({
      where: { id },
      include: ARTICLE_LIST_INCLUDE,
    });
    if (!article) throw new NotFoundException('Article not found.');
    return this.serialize(article, true);
  }

  async adminCreate(dto: CreateArticleDto, actorId: string) {
    if (dto.categoryId) await this.requireArticleCategory(dto.categoryId);
    const slug = await this.resolveSlug(dto.slug ?? dto.title);
    const status = dto.status ?? ContentStatus.DRAFT;
    const article = await this.prisma.article.create({
      data: {
        slug,
        title: dto.title.trim(),
        excerpt: dto.excerpt?.trim() || null,
        content: sanitizeHtml(dto.content),
        coverImageUrl: this.normalizeCoverUrl(dto.coverImageUrl),
        categoryId: dto.categoryId ?? null,
        tags: normalizeTags(dto.tags),
        seoTitle: dto.seoTitle?.trim() || null,
        seoDescription: dto.seoDescription?.trim() || null,
        status,
        authorId: actorId,
        publishedAt: status === ContentStatus.PUBLISHED ? new Date() : null,
      },
      include: ARTICLE_LIST_INCLUDE,
    });
    await this.audit.record('content.article_created', {
      userId: actorId,
      entityType: 'article',
      entityId: article.id,
    });
    return this.serialize(article, true);
  }

  async adminUpdate(id: string, dto: UpdateArticleDto, actorId: string) {
    const existing = await this.prisma.article.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Article not found.');
    if (dto.categoryId) await this.requireArticleCategory(dto.categoryId);

    const data: Prisma.ArticleUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.slug !== undefined) {
      data.slug = await this.resolveSlug(dto.slug, id);
    }
    if (dto.excerpt !== undefined) data.excerpt = dto.excerpt?.trim() || null;
    if (dto.content !== undefined) data.content = sanitizeHtml(dto.content);
    if (dto.coverImageUrl !== undefined) {
      data.coverImageUrl = this.normalizeCoverUrl(dto.coverImageUrl);
    }
    if (dto.categoryId !== undefined) {
      data.category = dto.categoryId
        ? { connect: { id: dto.categoryId } }
        : { disconnect: true };
    }
    if (dto.tags !== undefined) data.tags = normalizeTags(dto.tags);
    if (dto.seoTitle !== undefined) {
      data.seoTitle = dto.seoTitle?.trim() || null;
    }
    if (dto.seoDescription !== undefined) {
      data.seoDescription = dto.seoDescription?.trim() || null;
    }
    if (dto.status !== undefined) {
      data.status = dto.status;
      if (dto.status === ContentStatus.PUBLISHED && !existing.publishedAt) {
        data.publishedAt = new Date();
      }
      if (dto.status === ContentStatus.ARCHIVED) {
        data.archivedAt = new Date();
      }
    }

    const updated = await this.prisma.article.update({
      where: { id },
      data,
      include: ARTICLE_LIST_INCLUDE,
    });
    await this.audit.record('content.article_updated', {
      userId: actorId,
      entityType: 'article',
      entityId: id,
    });
    return this.serialize(updated, true);
  }

  async adminSetStatus(id: string, status: ContentStatus, actorId: string) {
    const existing = await this.prisma.article.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Article not found.');
    const updated = await this.prisma.article.update({
      where: { id },
      data: {
        status,
        ...(status === ContentStatus.PUBLISHED && !existing.publishedAt
          ? { publishedAt: new Date() }
          : {}),
        ...(status === ContentStatus.ARCHIVED
          ? { archivedAt: new Date() }
          : {}),
      },
      include: ARTICLE_LIST_INCLUDE,
    });
    await this.audit.record(`content.article_${status.toLowerCase()}`, {
      userId: actorId,
      entityType: 'article',
      entityId: id,
    });
    return this.serialize(updated, true);
  }

  async adminDelete(id: string, actorId: string) {
    const existing = await this.prisma.article.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Article not found.');
    await this.prisma.article.delete({ where: { id } });
    await this.audit.record('content.article_deleted', {
      userId: actorId,
      entityType: 'article',
      entityId: id,
    });
    return { ok: true };
  }

  /** Uploads an article image and returns a stable API-served URL. */
  async uploadImage(file: UploadedFileLike, actorId: string) {
    const maxBytes =
      this.config.get('STORAGE_IMAGE_MAX_MB', { infer: true }) * 1024 * 1024;
    const validated = validateUploadedFile(file, IMAGE_FILE_TYPES, maxBytes);
    const now = new Date();
    const key = `articles/${now.getUTCFullYear()}/${String(
      now.getUTCMonth() + 1,
    ).padStart(2, '0')}/${randomBytes(16).toString('hex')}.${validated.ext}`;
    await this.storage.putObject({
      key,
      body: file.buffer,
      contentType: validated.mimeType,
    });
    await this.audit.record('content.image_uploaded', {
      userId: actorId,
      entityType: 'article_image',
      entityId: key,
    });
    return {
      url: this.storage.publicImageUrl(key),
      key,
      mimeType: validated.mimeType,
      sizeBytes: file.size,
      originalName: sanitizeFileName(file.originalname),
    };
  }

  /* ============================== helpers ============================== */

  private async publicWhere(
    query: QueryArticlesDto,
  ): Promise<Prisma.ArticleWhereInput> {
    const where: Prisma.ArticleWhereInput = {
      status: ContentStatus.PUBLISHED,
    };
    if (query.category) {
      const category = await this.prisma.contentCategory.findFirst({
        where: {
          kind: 'ARTICLE',
          OR: [{ id: query.category }, { slug: query.category }],
        },
        select: { id: true },
      });
      if (!category) {
        where.id = '__none__';
      } else {
        where.categoryId = category.id;
      }
    }
    if (query.tag?.trim()) where.tags = { has: query.tag.trim() };
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { excerpt: { contains: search, mode: 'insensitive' } },
        { content: { contains: search, mode: 'insensitive' } },
      ];
    }
    return where;
  }

  private async requireArticleCategory(id: string) {
    const category = await this.prisma.contentCategory.findUnique({
      where: { id },
    });
    if (!category || category.kind !== 'ARTICLE') {
      throw new ConflictException('دسته‌بندی مقاله انتخاب‌شده معتبر نیست.');
    }
    return category;
  }

  private normalizeCoverUrl(value: string | null | undefined): string | null {
    if (!value) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('/api/v1/content/image?')
    ) {
      return trimmed;
    }
    throw new BadRequestException('آدرس تصویر کاور معتبر نیست.');
  }

  private async resolveSlug(base: string, excludeId?: string): Promise<string> {
    const candidate = slugify(base, 'article');
    const existing = await this.prisma.article.findFirst({
      where: { slug: candidate, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { id: true },
    });
    return existing ? uniqueSlug(candidate) : candidate;
  }

  private serialize(article: ArticleWithRelations, includeContent: boolean) {
    return {
      id: article.id,
      slug: article.slug,
      title: article.title,
      excerpt: article.excerpt,
      ...(includeContent ? { content: sanitizeHtml(article.content) } : {}),
      coverImageUrl: article.coverImageUrl,
      category: article.category,
      tags: article.tags,
      seoTitle: article.seoTitle,
      seoDescription: article.seoDescription,
      status: article.status,
      viewCount: article.viewCount,
      publishedAt: article.publishedAt,
      createdAt: article.createdAt,
      updatedAt: article.updatedAt,
      author: article.author
        ? {
            id: article.author.id,
            name:
              [article.author.firstName, article.author.lastName]
                .filter(Boolean)
                .join(' ') || null,
          }
        : null,
    };
  }
}

function normalizeTags(tags: string[] | undefined): string[] {
  if (!tags) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim();
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
    if (result.length >= 20) break;
  }
  return result;
}
