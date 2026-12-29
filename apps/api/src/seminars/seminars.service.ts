import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { paginate, pageOptions } from '../common/pagination.js';
import { slugify } from '../common/slug.js';
import {
  CourseField,
  SeminarRegistrationStatus,
  SeminarStatus,
} from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import type {
  CreateSeminarDto,
  QueryRegistrationsDto,
  QuerySeminarsDto,
  UpdateRegistrationStatusDto,
  UpdateSeminarDto,
} from './dto/seminars.dto.js';

/** Statuses that consume a seat of a seminar's capacity. */
const SEAT_STATUSES = [
  SeminarRegistrationStatus.PENDING,
  SeminarRegistrationStatus.CONFIRMED,
] as const;

const REGISTRATION_INCLUDE = {
  seminar: {
    select: {
      id: true,
      slug: true,
      title: true,
      field: true,
      teacherName: true,
      startsAt: true,
      endsAt: true,
      durationMinutes: true,
      price: true,
      coverImageUrl: true,
      joinUrl: true,
      status: true,
    },
  },
  orderItems: { select: { orderId: true } },
} satisfies Prisma.SeminarRegistrationInclude;

type RegistrationWithRelations = Prisma.SeminarRegistrationGetPayload<{
  include: typeof REGISTRATION_INCLUDE;
}>;

function serializeRegistration(row: RegistrationWithRelations) {
  const { seminar, orderItems, ...registration } = row;
  return {
    ...registration,
    seminar: {
      ...seminar,
      // The join link is only meaningful to confirmed participants of a
      // published seminar; hide it from everyone else.
      joinUrl: registration.status === SeminarRegistrationStatus.CONFIRMED ? seminar.joinUrl : null,
    },
    orderId: orderItems[0]?.orderId ?? null,
  };
}

/**
 * Phase 12: public seminar catalog with live capacity and student
 * registration. Payment lives in PaymentsService.createSeminarOrder.
 */
@Injectable()
export class SeminarsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly audit: AuditService,
  ) {}

  /* ------------------------------ public ------------------------------ */

  async list(query: QuerySeminarsDto) {
    const where: Prisma.SeminarWhereInput = { status: SeminarStatus.PUBLISHED };
    if (query.field === 'EXP' || query.field === 'MATH' || query.field === 'HUM') {
      where.field = query.field;
    }
    if (query.includeEnded !== 'true') {
      where.endsAt = { gte: new Date() };
    }
    const rows = await this.prisma.seminar.findMany({
      where,
      orderBy: { startsAt: 'asc' },
      take: query.limit ?? 50,
      include: {
        _count: { select: { registrations: { where: { status: { in: [...SEAT_STATUSES] } } } } },
      },
    });
    return {
      items: rows.map(({ _count, ...seminar }) => ({
        ...seminar,
        registered: _count.registrations,
        remaining: Math.max(seminar.capacity - _count.registrations, 0),
      })),
    };
  }

  /** Public detail; `user` (optional session) enriches with own registration. */
  async detail(slug: string, userId?: string) {
    const seminar = await this.prisma.seminar.findUnique({
      where: { slug },
      include: {
        _count: { select: { registrations: { where: { status: { in: [...SEAT_STATUSES] } } } } },
      },
    });
    if (!seminar || seminar.status !== SeminarStatus.PUBLISHED) {
      throw new NotFoundException('سمینار پیدا نشد.');
    }
    let myRegistration = null;
    if (userId) {
      const row = await this.prisma.seminarRegistration.findUnique({
        where: { seminarId_userId: { seminarId: seminar.id, userId } },
        include: REGISTRATION_INCLUDE,
      });
      myRegistration = row ? serializeRegistration(row) : null;
    }
    const { _count, ...rest } = seminar;
    return {
      ...rest,
      joinUrl: myRegistration?.seminar.joinUrl ?? null,
      registered: _count.registrations,
      remaining: Math.max(seminar.capacity - _count.registrations, 0),
      myRegistration,
    };
  }

  /* ------------------------------ student ------------------------------ */

  async register(userId: string, seminarId: string, idempotencyKey?: string) {
    const result = await this.payments.createSeminarOrder(userId, seminarId, idempotencyKey);
    const registration = result.registration
      ? await this.prisma.seminarRegistration.findUnique({
          where: { id: result.registration.id },
          include: REGISTRATION_INCLUDE,
        })
      : null;
    return {
      registration: registration ? serializeRegistration(registration) : null,
      order: result.order,
    };
  }

  async myRegistrations(userId: string) {
    const rows = await this.prisma.seminarRegistration.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: REGISTRATION_INCLUDE,
    });
    return { items: rows.map(serializeRegistration) };
  }

  async cancelMyRegistration(userId: string, registrationId: string) {
    const registration = await this.prisma.seminarRegistration.findFirst({
      where: { id: registrationId, userId },
      include: { seminar: { select: { endsAt: true } } },
    });
    if (!registration) throw new NotFoundException('ثبت‌نام پیدا نشد.');
    if (registration.status === SeminarRegistrationStatus.CANCELED) {
      return { ok: true as const };
    }
    if (
      registration.status === SeminarRegistrationStatus.ATTENDED ||
      registration.seminar.endsAt.getTime() <= Date.now()
    ) {
      throw new ConflictException('این سمینار برگزار شده است و قابل لغو نیست.');
    }
    if (registration.status === SeminarRegistrationStatus.CONFIRMED) {
      await this.prisma.seminarRegistration.update({
        where: { id: registration.id },
        data: { status: SeminarRegistrationStatus.CANCELED, canceledAt: new Date() },
      });
      await this.audit.record('seminar.canceled', {
        userId,
        entityType: 'seminar_registration',
        entityId: registration.id,
      });
      return { ok: true as const };
    }
    // PENDING: cancel through the order (releases the seat).
    await this.payments.cancelSeminarOrder(registration.id, userId);
    const stillThere = await this.prisma.seminarRegistration.findUnique({
      where: { id: registration.id },
    });
    if (stillThere && stillThere.status === SeminarRegistrationStatus.PENDING) {
      await this.prisma.seminarRegistration.update({
        where: { id: registration.id },
        data: { status: SeminarRegistrationStatus.CANCELED, canceledAt: new Date() },
      });
    }
    return { ok: true as const };
  }

  /* -------------------------------- admin -------------------------------- */

  async adminList(query: { status?: string; search?: string; includeAll?: boolean }) {
    const where: Prisma.SeminarWhereInput = {};
    if (query.status === 'DRAFT' || query.status === 'PUBLISHED' || query.status === 'ARCHIVED') {
      where.status = query.status;
    }
    if (query.search?.trim()) {
      where.OR = [
        { title: { contains: query.search.trim(), mode: 'insensitive' } },
        { slug: { contains: query.search.trim(), mode: 'insensitive' } },
      ];
    }
    const rows = await this.prisma.seminar.findMany({
      where,
      orderBy: { startsAt: 'desc' },
      take: 100,
      include: {
        _count: { select: { registrations: { where: { status: { in: [...SEAT_STATUSES] } } } } },
      },
    });
    return {
      items: rows.map(({ _count, ...seminar }) => ({
        ...seminar,
        registered: _count.registrations,
        remaining: Math.max(seminar.capacity - _count.registrations, 0),
      })),
    };
  }

  async adminCreate(dto: CreateSeminarDto, actorId: string) {
    const startsAt = new Date(dto.startsAt);
    if (Number.isNaN(startsAt.getTime())) {
      throw new BadRequestException('زمان شروع نامعتبر است.');
    }
    const duration = dto.durationMinutes ?? 90;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : new Date(startsAt.getTime() + duration * 60_000);
    if (endsAt <= startsAt) {
      throw new BadRequestException('زمان پایان باید بعد از شروع باشد.');
    }
    const slug = slugify(dto.slug || dto.title, 'seminar');
    const duplicate = await this.prisma.seminar.findUnique({ where: { slug } });
    if (duplicate) throw new ConflictException('سمیناری با این نشانی وجود دارد.');
    const status = dto.status ?? SeminarStatus.DRAFT;
    const row = await this.prisma.seminar.create({
      data: {
        slug,
        title: dto.title.trim(),
        field: dto.field,
        teacherName: dto.teacherName.trim(),
        teacherBio: dto.teacherBio?.trim() || null,
        intro: dto.intro?.trim() || null,
        agenda: (dto.agenda ?? []) as unknown as Prisma.InputJsonValue,
        startsAt,
        endsAt,
        durationMinutes: duration,
        capacity: dto.capacity ?? 100,
        price: dto.price ?? 0,
        coverImageUrl: dto.coverImageUrl?.trim() || null,
        joinUrl: dto.joinUrl?.trim() || null,
        status,
        publishedAt: status === SeminarStatus.PUBLISHED ? new Date() : null,
      },
    });
    await this.audit.record('seminar.created', {
      userId: actorId,
      entityType: 'seminar',
      entityId: row.id,
    });
    return row;
  }

  async adminUpdate(id: string, dto: UpdateSeminarDto, actorId: string) {
    const existing = await this.prisma.seminar.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('سمینار پیدا نشد.');
    if (dto.slug && dto.slug !== existing.slug) {
      const slug = slugify(dto.slug, 'seminar');
      const duplicate = await this.prisma.seminar.findUnique({ where: { slug } });
      if (duplicate) throw new ConflictException('سمیناری با این نشانی وجود دارد.');
      await this.prisma.seminar.update({ where: { id }, data: { slug } });
    }
    if (dto.capacity !== undefined) {
      const taken = await this.prisma.seminarRegistration.count({
        where: { seminarId: id, status: { in: [...SEAT_STATUSES] } },
      });
      if (dto.capacity < taken) {
        throw new BadRequestException('ظرفیت نمی‌تواند از ثبت‌نام‌های فعال کمتر باشد.');
      }
    }
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : undefined;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : undefined;
    if ((startsAt && Number.isNaN(startsAt.getTime())) || (endsAt && Number.isNaN(endsAt.getTime()))) {
      throw new BadRequestException('زمان نامعتبر است.');
    }
    const row = await this.prisma.seminar.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.field !== undefined ? { field: dto.field } : {}),
        ...(dto.teacherName !== undefined ? { teacherName: dto.teacherName.trim() } : {}),
        ...(dto.teacherBio !== undefined ? { teacherBio: dto.teacherBio?.trim() || null } : {}),
        ...(dto.intro !== undefined ? { intro: dto.intro?.trim() || null } : {}),
        ...(dto.agenda !== undefined ? { agenda: dto.agenda as unknown as Prisma.InputJsonValue } : {}),
        ...(startsAt ? { startsAt } : {}),
        ...(endsAt ? { endsAt } : {}),
        ...(dto.durationMinutes !== undefined ? { durationMinutes: dto.durationMinutes } : {}),
        ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
        ...(dto.price !== undefined ? { price: dto.price } : {}),
        ...(dto.coverImageUrl !== undefined ? { coverImageUrl: dto.coverImageUrl?.trim() || null } : {}),
        ...(dto.joinUrl !== undefined ? { joinUrl: dto.joinUrl?.trim() || null } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      },
    });
    await this.audit.record('seminar.updated', {
      userId: actorId,
      entityType: 'seminar',
      entityId: id,
    });
    return row;
  }

  async adminSetStatus(id: string, status: SeminarStatus, actorId: string) {
    const existing = await this.prisma.seminar.findUnique({
      where: { id },
      select: { publishedAt: true },
    });
    if (!existing) throw new NotFoundException('سمینار پیدا نشد.');
    const row = await this.prisma.seminar.update({
      where: { id },
      data: {
        status,
        ...(status === SeminarStatus.PUBLISHED && !existing.publishedAt
          ? { publishedAt: new Date() }
          : {}),
      },
    });
    await this.audit.record(
      status === SeminarStatus.PUBLISHED ? 'seminar.published' : 'seminar.archived',
      { userId: actorId, entityType: 'seminar', entityId: id },
    );
    return row;
  }

  /** Deletes a seminar only while nobody registered for it. */
  async adminDelete(id: string, actorId: string) {
    const taken = await this.prisma.seminarRegistration.count({ where: { seminarId: id } });
    if (taken > 0) {
      throw new ConflictException('برای این سمینار ثبت‌نام وجود دارد؛ به‌جای حذف، آرشیوش کن.');
    }
    await this.prisma.seminar.delete({ where: { id } });
    await this.audit.record('seminar.deleted', {
      userId: actorId,
      entityType: 'seminar',
      entityId: id,
    });
    return { ok: true as const };
  }

  async adminListRegistrations(seminarId: string, query: QueryRegistrationsDto) {
    const seminar = await this.prisma.seminar.findUnique({
      where: { id: seminarId },
      select: { id: true },
    });
    if (!seminar) throw new NotFoundException('سمینار پیدا نشد.');
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.SeminarRegistrationWhereInput = { seminarId };
    if (this.isRegistrationStatus(query.status)) where.status = query.status;
    const [total, items] = await Promise.all([
      this.prisma.seminarRegistration.count({ where }),
      this.prisma.seminarRegistration.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
        include: {
          seminar: { select: { title: true } },
          user: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } },
        },
      }),
    ]);
    return paginate(
      items.map(({ seminar: s, user, ...row }) => ({
        ...row,
        seminarTitle: s.title,
        user,
      })),
      total,
      options,
    );
  }

  async adminUpdateRegistration(
    id: string,
    dto: UpdateRegistrationStatusDto,
    actorId: string,
  ) {
    const existing = await this.prisma.seminarRegistration.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('ثبت‌نام پیدا نشد.');
    const transitions: Record<SeminarRegistrationStatus, SeminarRegistrationStatus[]> = {
      [SeminarRegistrationStatus.PENDING]: [
        SeminarRegistrationStatus.CONFIRMED,
        SeminarRegistrationStatus.CANCELED,
      ],
      [SeminarRegistrationStatus.CONFIRMED]: [
        SeminarRegistrationStatus.ATTENDED,
        SeminarRegistrationStatus.CANCELED,
      ],
      [SeminarRegistrationStatus.ATTENDED]: [],
      [SeminarRegistrationStatus.CANCELED]: [],
    };
    if (!transitions[existing.status].includes(dto.status)) {
      throw new ConflictException('این تغییر وضعیت مجاز نیست.');
    }
    const row = await this.prisma.seminarRegistration.update({
      where: { id },
      data: {
        status: dto.status,
        ...(dto.status === SeminarRegistrationStatus.CANCELED ? { canceledAt: new Date() } : {}),
      },
    });
    await this.audit.record('seminar.registration_status', {
      userId: actorId,
      entityType: 'seminar_registration',
      entityId: id,
      metadata: { status: dto.status },
    });
    return row;
  }

  /* ------------------------------ helpers ------------------------------ */

  private isRegistrationStatus(value?: string): value is SeminarRegistrationStatus {
    return Object.values(SeminarRegistrationStatus).includes(value as SeminarRegistrationStatus);
  }
}
