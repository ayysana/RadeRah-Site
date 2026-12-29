import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { slugify } from '../common/slug.js';
import { paginate, pageOptions } from '../common/pagination.js';
import {
  BannerPosition,
  CmsPageStatus,
  DiscountType,
} from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import type {
  CmsBlockInput,
  CreateBannerDto,
  CreateDiscountDto,
  CreatePageDto,
  UpdateBannerDto,
  UpdateDiscountDto,
  UpdatePageDto,
} from './dto/cms.dto.js';

const ALLOWED_TYPES = new Set(['heading', 'paragraph', 'list', 'faq', 'cta']);
const clip = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;

/**
 * Whitelists the supported block shapes before persisting. Anything the
 * public renderer does not understand is dropped, never thrown at the
 * admin — an invalid block silently disappears instead of breaking /p/:slug.
 */
function normalizeBlocks(input: unknown[]): CmsBlockInput[] {
  const out: CmsBlockInput[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const block = raw as Record<string, unknown>;
    const type = typeof block.type === 'string' ? block.type : '';
    if (!ALLOWED_TYPES.has(type)) continue;
    const next: CmsBlockInput = { type } as CmsBlockInput;
    const text = clip(block.text, 4_000);
    if (text) next.text = text;
    if (type === 'list' && Array.isArray(block.items)) {
      const items = block.items
        .map((item) => clip(item, 300))
        .filter((item): item is string => Boolean(item))
        .slice(0, 50);
      if (items.length > 0) next.items = items;
    }
    if (type === 'faq' && Array.isArray(block.faq)) {
      const faq = block.faq
        .map((pair) =>
          pair && typeof pair === 'object'
            ? { q: clip((pair as Record<string, unknown>).q, 300) ?? '', a: clip((pair as Record<string, unknown>).a, 2_000) ?? '' }
            : null,
        )
        .filter((pair): pair is { q: string; a: string } => Boolean(pair && pair.q))
        .slice(0, 50);
      if (faq.length > 0) next.faq = faq;
    }
    if (type === 'cta') {
      const linkUrl = clip(block.linkUrl, 500);
      if (linkUrl) {
        next.linkUrl = linkUrl;
        const linkLabel = clip(block.linkLabel, 60);
        if (linkLabel) next.linkLabel = linkLabel;
      }
    }
    out.push(next);
  }
  return out;
}

export type CmsBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; text?: string; items: string[] }
  | { type: 'faq'; items?: string[]; faq: Array<{ q: string; a: string }> }
  | { type: 'cta'; text?: string; linkUrl: string; linkLabel?: string };

/**
 * Phase 13: operator-editable public pages, marketing banners and checkout
 * discount codes. Public reads are cached at the HTTP layer (short TTL in
 * main.ts); every write revalidates nothing automatically — content changes
 * appear on the next cache expiry.
 */
@Injectable()
export class CmsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /* ------------------------------ pages: public ------------------------------ */

  /** A published page by slug — 404 keeps unpublished pages invisible. */
  async publicPage(slug: string) {
    const page = await this.prisma.cmsPage.findUnique({ where: { slug } });
    if (!page || page.status !== CmsPageStatus.PUBLISHED) {
      throw new NotFoundException('صفحه پیدا نشد.');
    }
    return page;
  }

  async listPages(query: { status?: string; page?: number; limit?: number }) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.CmsPageWhereInput = {};
    if (query.status === 'DRAFT' || query.status === 'PUBLISHED' || query.status === 'ARCHIVED') {
      where.status = query.status;
    }
    const [total, items] = await Promise.all([
      this.prisma.cmsPage.count({ where }),
      this.prisma.cmsPage.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: options.skip,
        take: options.take,
      }),
    ]);
    return paginate(items, total, options);
  }

  async createPage(dto: CreatePageDto, actorId: string) {
    const slug = slugify(dto.slug, 'page');
    const duplicate = await this.prisma.cmsPage.findUnique({ where: { slug } });
    if (duplicate) throw new ConflictException('صفحه‌ای با این نشانی وجود دارد.');
    const status = dto.status ?? CmsPageStatus.DRAFT;
    const blocks = normalizeBlocks(dto.blocks ?? []);
    if (blocks.length === 0) {
      throw new BadRequestException('محتوای صفحه خالی است.');
    }
    const row = await this.prisma.cmsPage.create({
      data: {
        slug,
        title: dto.title.trim(),
        blocks: blocks as unknown as Prisma.InputJsonValue,
        seoTitle: dto.seoTitle?.trim() || null,
        seoDescription: dto.seoDescription?.trim() || null,
        status,
        publishedAt: status === CmsPageStatus.PUBLISHED ? new Date() : null,
      },
    });
    await this.audit.record('cms.page_created', {
      userId: actorId,
      entityType: 'cms_page',
      entityId: row.id,
    });
    return row;
  }

  async updatePage(id: string, dto: UpdatePageDto, actorId: string) {
    const existing = await this.prisma.cmsPage.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('صفحه پیدا نشد.');
    if (dto.slug && slugify(dto.slug, 'page') !== existing.slug) {
      const slug = slugify(dto.slug, 'page');
      const duplicate = await this.prisma.cmsPage.findUnique({ where: { slug } });
      if (duplicate) throw new ConflictException('صفحه‌ای با این نشانی وجود دارد.');
      await this.prisma.cmsPage.update({ where: { id }, data: { slug } });
    }
    let normalizedBlocks: CmsBlockInput[] | undefined;
    if (dto.blocks !== undefined) {
      normalizedBlocks = normalizeBlocks(dto.blocks);
      if (normalizedBlocks.length === 0) {
        throw new BadRequestException('محتوای صفحه خالی است.');
      }
    }
    const row = await this.prisma.cmsPage.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(normalizedBlocks !== undefined ? { blocks: normalizedBlocks as unknown as Prisma.InputJsonValue } : {}),
        ...(dto.seoTitle !== undefined ? { seoTitle: dto.seoTitle?.trim() || null } : {}),
        ...(dto.seoDescription !== undefined ? { seoDescription: dto.seoDescription?.trim() || null } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.status === CmsPageStatus.PUBLISHED && !existing.publishedAt
          ? { publishedAt: new Date() }
          : {}),
      },
    });
    await this.audit.record('cms.page_updated', {
      userId: actorId,
      entityType: 'cms_page',
      entityId: id,
    });
    return row;
  }

  async setPageStatus(id: string, status: CmsPageStatus, actorId: string) {
    const existing = await this.prisma.cmsPage.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('صفحه پیدا نشد.');
    const row = await this.prisma.cmsPage.update({
      where: { id },
      data: {
        status,
        ...(status === CmsPageStatus.PUBLISHED && !existing.publishedAt ? { publishedAt: new Date() } : {}),
      },
    });
    await this.audit.record('cms.page_status', {
      userId: actorId,
      entityType: 'cms_page',
      entityId: id,
      metadata: { status },
    });
    return row;
  }

  async deletePage(id: string, actorId: string) {
    await this.prisma.cmsPage.delete({ where: { id } }).catch(() => {
      throw new NotFoundException('صفحه پیدا نشد.');
    });
    await this.audit.record('cms.page_deleted', {
      userId: actorId,
      entityType: 'cms_page',
      entityId: id,
    });
    return { ok: true as const };
  }

  /* ------------------------------ banners ------------------------------ */

  /** Active banners for a position, time-window aware, ordered. */
  async publicBanners(position: BannerPosition) {
    const now = new Date();
    const banners = await this.prisma.banner.findMany({
      where: {
        position,
        isActive: true,
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
      },
      orderBy: { order: 'asc' },
      take: 10,
    });
    return { items: banners };
  }

  async listBanners(query: { position?: string; page?: number; limit?: number }) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.BannerWhereInput = {};
    if (query.position === 'HOME_HERO' || query.position === 'HOME_STRIP') {
      where.position = query.position;
    }
    const [total, items] = await Promise.all([
      this.prisma.banner.count({ where }),
      this.prisma.banner.findMany({
        where,
        orderBy: [{ position: 'asc' }, { order: 'asc' }],
        skip: options.skip,
        take: options.take,
      }),
    ]);
    return paginate(items, total, options);
  }

  async createBanner(dto: CreateBannerDto, actorId: string) {
    const row = await this.prisma.banner.create({
      data: {
        position: dto.position,
        title: dto.title.trim(),
        subtitle: dto.subtitle?.trim() || null,
        imageUrl: dto.imageUrl?.trim() || null,
        linkUrl: dto.linkUrl?.trim() || null,
        buttonLabel: dto.buttonLabel?.trim() || null,
        order: dto.order ?? 0,
        isActive: dto.isActive ?? true,
        startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
        endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
      },
    });
    await this.audit.record('cms.banner_created', {
      userId: actorId,
      entityType: 'banner',
      entityId: row.id,
    });
    return row;
  }

  async updateBanner(id: string, dto: UpdateBannerDto, actorId: string) {
    const existing = await this.prisma.banner.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('بنر پیدا نشد.');
    const row = await this.prisma.banner.update({
      where: { id },
      data: {
        ...(dto.position !== undefined ? { position: dto.position } : {}),
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.subtitle !== undefined ? { subtitle: dto.subtitle?.trim() || null } : {}),
        ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl?.trim() || null } : {}),
        ...(dto.linkUrl !== undefined ? { linkUrl: dto.linkUrl?.trim() || null } : {}),
        ...(dto.buttonLabel !== undefined ? { buttonLabel: dto.buttonLabel?.trim() || null } : {}),
        ...(dto.order !== undefined ? { order: dto.order } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.startsAt !== undefined ? { startsAt: dto.startsAt ? new Date(dto.startsAt) : null } : {}),
        ...(dto.endsAt !== undefined ? { endsAt: dto.endsAt ? new Date(dto.endsAt) : null } : {}),
      },
    });
    await this.audit.record('cms.banner_updated', {
      userId: actorId,
      entityType: 'banner',
      entityId: id,
    });
    return row;
  }

  async deleteBanner(id: string, actorId: string) {
    await this.prisma.banner.delete({ where: { id } }).catch(() => {
      throw new NotFoundException('بنر پیدا نشد.');
    });
    await this.audit.record('cms.banner_deleted', {
      userId: actorId,
      entityType: 'banner',
      entityId: id,
    });
    return { ok: true as const };
  }

  /* ------------------------------ discounts ------------------------------ */

  async listDiscounts(query: { page?: number; limit?: number }) {
    const options = pageOptions(query.page, query.limit);
    const [total, items] = await Promise.all([
      this.prisma.discountCode.count(),
      this.prisma.discountCode.findMany({
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
      }),
    ]);
    return paginate(items, total, options);
  }

  async createDiscount(dto: CreateDiscountDto, actorId: string) {
    const code = dto.code.trim().toUpperCase();
    if (dto.type === DiscountType.PERCENT && (dto.value < 1 || dto.value > 100)) {
      throw new BadRequestException('درصد تخفیف باید بین ۱ تا ۱۰۰ باشد.');
    }
    if (dto.type === DiscountType.FIXED && dto.value < 1_000) {
      throw new BadRequestException('مبلغ تخفیف نامعتبر است.');
    }
    const duplicate = await this.prisma.discountCode.findUnique({ where: { code } });
    if (duplicate) throw new ConflictException('کدی با این نام وجود دارد.');
    const row = await this.prisma.discountCode.create({
      data: {
        code,
        type: dto.type,
        value: dto.value,
        minAmount: dto.minAmount ?? 0,
        maxUses: dto.maxUses ?? 0,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        isActive: dto.isActive ?? true,
        note: dto.note?.trim() || null,
        createdById: actorId,
      },
    });
    await this.audit.record('cms.discount_created', {
      userId: actorId,
      entityType: 'discount_code',
      entityId: row.id,
      metadata: { code, type: dto.type, value: dto.value },
    });
    return row;
  }

  async updateDiscount(id: string, dto: UpdateDiscountDto, actorId: string) {
    const existing = await this.prisma.discountCode.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('کد تخفیف پیدا نشد.');
    if (dto.code && dto.code.trim().toUpperCase() !== existing.code) {
      const code = dto.code.trim().toUpperCase();
      const duplicate = await this.prisma.discountCode.findUnique({ where: { code } });
      if (duplicate) throw new ConflictException('کدی با این نام وجود دارد.');
      await this.prisma.discountCode.update({ where: { id }, data: { code } });
    }
    if (dto.value !== undefined && dto.type) {
      this.validateDiscountValue(dto.type, dto.value);
    }
    const row = await this.prisma.discountCode.update({
      where: { id },
      data: {
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        ...(dto.value !== undefined ? { value: dto.value } : {}),
        ...(dto.minAmount !== undefined ? { minAmount: dto.minAmount } : {}),
        ...(dto.maxUses !== undefined ? { maxUses: dto.maxUses } : {}),
        ...(dto.expiresAt !== undefined ? { expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.note !== undefined ? { note: dto.note?.trim() || null } : {}),
      },
    });
    await this.audit.record('cms.discount_updated', {
      userId: actorId,
      entityType: 'discount_code',
      entityId: id,
    });
    return row;
  }

  async deleteDiscount(id: string, actorId: string) {
    const used = await this.prisma.order.count({ where: { discountCodeId: id } });
    if (used > 0) {
      throw new ConflictException(
        'این کد در سفارش‌ها استفاده شده است؛ به‌جای حذف، غیرفعالش کن.',
      );
    }
    await this.prisma.discountCode.delete({ where: { id } }).catch(() => {
      throw new NotFoundException('کد تخفیف پیدا نشد.');
    });
    await this.audit.record('cms.discount_deleted', {
      userId: actorId,
      entityType: 'discount_code',
      entityId: id,
    });
    return { ok: true as const };
  }

  private validateDiscountValue(type: DiscountType, value: number) {
    if (type === DiscountType.PERCENT && (value < 1 || value > 100)) {
      throw new BadRequestException('درصد تخفیف باید بین ۱ تا ۱۰۰ باشد.');
    }
    if (type === DiscountType.FIXED && value < 1_000) {
      throw new BadRequestException('مبلغ تخفیف نامعتبر است.');
    }
  }
}
