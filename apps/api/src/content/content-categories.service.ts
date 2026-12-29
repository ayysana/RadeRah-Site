import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { slugify, uniqueSlug } from '../common/slug.js';
import type { ContentCategoryKind } from '../generated/prisma/enums.js';
import type {
  CreateContentCategoryDto,
  UpdateContentCategoryDto,
} from './dto/content.dto.js';

@Injectable()
export class ContentCategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list(kind: ContentCategoryKind, includeInactive = false) {
    return this.prisma.contentCategory.findMany({
      where: { kind, ...(includeInactive ? {} : { isActive: true }) },
      orderBy: [{ order: 'asc' }, { name: 'asc' }],
      include: {
        _count: { select: { articles: true, files: true } },
      },
    });
  }

  async create(dto: CreateContentCategoryDto, actorId: string) {
    const slug = await this.resolveSlug(dto.kind, dto.slug ?? dto.name);
    const category = await this.prisma.contentCategory.create({
      data: {
        kind: dto.kind,
        slug,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        order: dto.order ?? 0,
        isActive: dto.isActive ?? true,
      },
    });
    await this.audit.record('content.category_created', {
      userId: actorId,
      entityType: 'content_category',
      entityId: category.id,
      metadata: { kind: dto.kind },
    });
    return category;
  }

  async update(id: string, dto: UpdateContentCategoryDto, actorId: string) {
    const existing = await this.prisma.contentCategory.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException('Category not found.');

    const category = await this.prisma.contentCategory.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.slug !== undefined
          ? { slug: await this.resolveSlug(existing.kind, dto.slug, id) }
          : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.order !== undefined ? { order: dto.order } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
    await this.audit.record('content.category_updated', {
      userId: actorId,
      entityType: 'content_category',
      entityId: id,
    });
    return category;
  }

  async remove(id: string, actorId: string) {
    const existing = await this.prisma.contentCategory.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException('Category not found.');
    await this.prisma.contentCategory.delete({ where: { id } });
    await this.audit.record('content.category_deleted', {
      userId: actorId,
      entityType: 'content_category',
      entityId: id,
    });
    return { ok: true };
  }

  async requireCategory(id: string, kind: ContentCategoryKind) {
    const category = await this.prisma.contentCategory.findUnique({
      where: { id },
    });
    if (!category || category.kind !== kind) {
      throw new ConflictException('دسته‌بندی انتخاب‌شده معتبر نیست.');
    }
    return category;
  }

  private async resolveSlug(
    kind: ContentCategoryKind,
    base: string,
    excludeId?: string,
  ): Promise<string> {
    const candidate = slugify(base, 'category');
    const existing = await this.prisma.contentCategory.findFirst({
      where: {
        kind,
        slug: candidate,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    return existing ? uniqueSlug(candidate) : candidate;
  }
}
