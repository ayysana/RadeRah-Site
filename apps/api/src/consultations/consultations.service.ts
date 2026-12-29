import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { paginate, pageOptions } from '../common/pagination.js';
import {
  ConsultationBookingStatus,
  ConsultationFormat,
  ConsultationSlotStatus,
  CourseField,
} from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import type {
  CreateBookingDto,
  CreateConsultantDto,
  CreateSlotsDto,
  QueryBookingsDto,
  QueryConsultantsDto,
  QuerySlotsDto,
  UpdateBookingStatusDto,
  UpdateConsultantDto,
  UpdateSlotDto,
} from './dto/consultations.dto.js';

/** Statuses that consume a seat of a slot's capacity. */
const SEAT_STATUSES = [
  ConsultationBookingStatus.PENDING,
  ConsultationBookingStatus.CONFIRMED,
] as const;

const SLOT_INCLUDE = {
  consultant: {
    select: {
      id: true,
      name: true,
      field: true,
      rank: true,
      rating: true,
      price: true,
      avatarUrl: true,
      isActive: true,
    },
  },
  _count: {
    select: { bookings: { where: { status: { in: [...SEAT_STATUSES] } } } },
  },
} satisfies Prisma.ConsultationSlotInclude;

type SlotWithMeta = Prisma.ConsultationSlotGetPayload<{
  include: typeof SLOT_INCLUDE;
}>;

function serializeSlot(slot: SlotWithMeta) {
  return {
    id: slot.id,
    consultantId: slot.consultantId,
    consultant: slot.consultant,
    startsAt: slot.startsAt,
    durationMinutes: slot.durationMinutes,
    format: slot.format,
    capacity: slot.capacity,
    price: slot.price,
    status: slot.status,
    remaining: Math.max(slot.capacity - slot._count.bookings, 0),
  };
}

const BOOKING_INCLUDE = {
  slot: {
    include: {
      consultant: {
        select: { id: true, name: true, field: true, rank: true, avatarUrl: true },
      },
    },
  },
  orderItems: { select: { orderId: true } },
} satisfies Prisma.ConsultationBookingInclude;

type BookingWithRelations = Prisma.ConsultationBookingGetPayload<{
  include: typeof BOOKING_INCLUDE;
}>;

function serializeBooking(booking: BookingWithRelations) {
  return {
    id: booking.id,
    status: booking.status,
    grade: booking.grade,
    note: booking.note,
    createdAt: booking.createdAt,
    canceledAt: booking.canceledAt,
    slot: {
      id: booking.slot.id,
      startsAt: booking.slot.startsAt,
      durationMinutes: booking.slot.durationMinutes,
      format: booking.slot.format,
      price: booking.slot.price,
      status: booking.slot.status,
      consultant: booking.slot.consultant,
    },
    orderId: booking.orderItems[0]?.orderId ?? null,
  };
}

/**
 * Phase 12: consultants, their bookable schedules and student bookings.
 * Payments live in PaymentsService (createConsultationOrder) — this module
 * owns discovery (who/when/remaining capacity) and lifecycle management.
 */
@Injectable()
export class ConsultationsService {
  private readonly logger = new Logger(ConsultationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly audit: AuditService,
  ) {}

  /* ------------------------------ public ------------------------------ */

  async listConsultants(query: QueryConsultantsDto) {
    const where: Prisma.ConsultantWhereInput = { isActive: true };
    if (query.field === 'EXP' || query.field === 'MATH' || query.field === 'HUM') {
      where.field = query.field;
    }
    const until = new Date(Date.now() + 30 * 86_400_000);
    const consultants = await this.prisma.consultant.findMany({
      where,
      orderBy: [{ rating: 'desc' }, { sessionsCount: 'desc' }],
      take: query.limit ?? 50,
      include: {
        slots: {
          where: {
            status: ConsultationSlotStatus.OPEN,
            startsAt: { gte: new Date(), lte: until },
          },
          select: { id: true, price: true, capacity: true },
        },
      },
    });
    const items = consultants.map((consultant) => {
      const { slots, ...row } = consultant;
      return {
        ...row,
        openSlots: slots.length,
        minPrice: slots.length
          ? Math.min(...slots.map((slot) => slot.price))
          : consultant.price,
      };
    });
    return { items };
  }

  /** Open future slots of one consultant with remaining capacity. */
  async consultantSlots(consultantId: string, query: QuerySlotsDto) {
    const consultant = await this.prisma.consultant.findUnique({
      where: { id: consultantId },
      select: { id: true, isActive: true },
    });
    if (!consultant) throw new NotFoundException('مشاور پیدا نشد.');
    const days = query.days ?? 14;
    const slots = await this.prisma.consultationSlot.findMany({
      where: {
        consultantId,
        status: ConsultationSlotStatus.OPEN,
        startsAt: { gte: new Date(), lte: new Date(Date.now() + days * 86_400_000) },
      },
      orderBy: { startsAt: 'asc' },
      include: SLOT_INCLUDE,
    });
    return { items: slots.map(serializeSlot) };
  }

  /* ------------------------------ student ------------------------------ */

  async book(userId: string, dto: CreateBookingDto, idempotencyKey?: string) {
    const result = await this.payments.createConsultationOrder(
      userId,
      { slotId: dto.slotId, grade: dto.grade, note: dto.note },
      idempotencyKey,
    );
    const booking = result.booking
      ? await this.prisma.consultationBooking.findUnique({
          where: { id: result.booking.id },
          include: BOOKING_INCLUDE,
        })
      : null;
    return {
      booking: booking ? serializeBooking(booking) : null,
      order: result.order,
    };
  }

  async myBookings(userId: string) {
    const rows = await this.prisma.consultationBooking.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: BOOKING_INCLUDE,
    });
    return { items: rows.map(serializeBooking) };
  }

  /** Cancels an own booking (and its unpaid order) before the session. */
  async cancelMyBooking(userId: string, bookingId: string) {
    const booking = await this.prisma.consultationBooking.findFirst({
      where: { id: bookingId, userId },
      include: { slot: { select: { startsAt: true } } },
    });
    if (!booking) throw new NotFoundException('رزرو پیدا نشد.');
    if (booking.status === ConsultationBookingStatus.CANCELED) return { ok: true as const };
    if (booking.status === ConsultationBookingStatus.COMPLETED || booking.status === ConsultationBookingStatus.NO_SHOW) {
      throw new ConflictException('این جلسه برگزار شده است و قابل لغو نیست.');
    }
    if (booking.status === ConsultationBookingStatus.CONFIRMED) {
      if (booking.slot.startsAt.getTime() <= Date.now()) {
        throw new ConflictException('جلسه شروع شده است؛ برای لغو با پشتیبانی تماس بگیر.');
      }
      // A confirmed (paid or free) seat: release the seat directly. Paid
      // sessions are refunded through the standard support/refund flow.
      await this.prisma.consultationBooking.update({
        where: { id: booking.id },
        data: { status: ConsultationBookingStatus.CANCELED, canceledAt: new Date() },
      });
      await this.audit.record('consultation.canceled', {
        userId,
        entityType: 'consultation_booking',
        entityId: booking.id,
      });
      return { ok: true as const };
    }
    // PENDING: cancel via the order path (releases the seat + discount).
    await this.payments.cancelBookingOrder(booking.id, userId);
    const stillThere = await this.prisma.consultationBooking.findUnique({
      where: { id: booking.id },
    });
    if (stillThere && stillThere.status === ConsultationBookingStatus.PENDING) {
      // Free bookings never created an order — release the seat directly.
      await this.prisma.consultationBooking.update({
        where: { id: booking.id },
        data: { status: ConsultationBookingStatus.CANCELED, canceledAt: new Date() },
      });
    }
    return { ok: true as const };
  }

  /* -------------------------------- admin -------------------------------- */

  async adminListConsultants(query: { search?: string; includeInactive?: boolean }) {
    const where: Prisma.ConsultantWhereInput = {};
    if (query.search?.trim()) {
      where.name = { contains: query.search.trim(), mode: 'insensitive' };
    }
    if (!query.includeInactive) where.isActive = true;
    const rows = await this.prisma.consultant.findMany({
      where,
      orderBy: [{ isActive: 'desc' }, { rating: 'desc' }],
      include: {
        _count: {
          select: {
            slots: { where: { status: ConsultationSlotStatus.OPEN, startsAt: { gte: new Date() } } },
            bookings: { where: { status: { in: [...SEAT_STATUSES] } } },
          },
        },
      },
    });
    return {
      items: rows.map(({ _count, ...row }) => ({
        ...row,
        openSlots: _count.slots,
        activeBookings: _count.bookings,
      })),
    };
  }

  async adminCreateConsultant(dto: CreateConsultantDto, actorId: string) {
    const row = await this.prisma.consultant.create({
      data: {
        name: dto.name.trim(),
        field: dto.field,
        rank: dto.rank?.trim() || null,
        yearsOfExperience: dto.yearsOfExperience ?? 0,
        sessionsCount: dto.sessionsCount ?? 0,
        rating: dto.rating ?? 0,
        price: dto.price ?? 0,
        bio: dto.bio?.trim() || null,
        tags: dto.tags ?? [],
        avatarUrl: dto.avatarUrl?.trim() || null,
        isActive: dto.isActive ?? true,
      },
    });
    await this.audit.record('consultant.created', {
      userId: actorId,
      entityType: 'consultant',
      entityId: row.id,
    });
    return row;
  }

  async adminUpdateConsultant(id: string, dto: UpdateConsultantDto, actorId: string) {
    const existing = await this.prisma.consultant.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('مشاور پیدا نشد.');
    const row = await this.prisma.consultant.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.field !== undefined ? { field: dto.field } : {}),
        ...(dto.rank !== undefined ? { rank: dto.rank?.trim() || null } : {}),
        ...(dto.yearsOfExperience !== undefined ? { yearsOfExperience: dto.yearsOfExperience } : {}),
        ...(dto.sessionsCount !== undefined ? { sessionsCount: dto.sessionsCount } : {}),
        ...(dto.rating !== undefined ? { rating: dto.rating } : {}),
        ...(dto.price !== undefined ? { price: dto.price } : {}),
        ...(dto.bio !== undefined ? { bio: dto.bio?.trim() || null } : {}),
        ...(dto.tags !== undefined ? { tags: dto.tags } : {}),
        ...(dto.avatarUrl !== undefined ? { avatarUrl: dto.avatarUrl?.trim() || null } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
    await this.audit.record('consultant.updated', {
      userId: actorId,
      entityType: 'consultant',
      entityId: id,
    });
    return row;
  }

  /** Deletes a consultant only when nothing has ever been booked with it. */
  async adminDeleteConsultant(id: string, actorId: string) {
    const bookings = await this.prisma.consultationBooking.count({
      where: { slot: { consultantId: id } },
    });
    if (bookings > 0) {
      throw new ConflictException(
        'برای این مشاور رزرو ثبت شده است؛ به‌جای حذف، غیرفعالش کن.',
      );
    }
    await this.prisma.consultant.delete({ where: { id } });
    await this.audit.record('consultant.deleted', {
      userId: actorId,
      entityType: 'consultant',
      entityId: id,
    });
    return { ok: true as const };
  }

  async adminListSlots(
    consultantId: string,
    query: { status?: string; page?: number; limit?: number },
  ) {
    const consultant = await this.prisma.consultant.findUnique({
      where: { id: consultantId },
      select: { id: true, price: true },
    });
    if (!consultant) throw new NotFoundException('مشاور پیدا نشد.');
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.ConsultationSlotWhereInput = { consultantId };
    if (query.status === 'OPEN' || query.status === 'CLOSED' || query.status === 'CANCELLED') {
      where.status = query.status;
    }
    const [total, items] = await Promise.all([
      this.prisma.consultationSlot.count({ where }),
      this.prisma.consultationSlot.findMany({
        where,
        orderBy: { startsAt: 'asc' },
        skip: options.skip,
        take: options.take,
        include: SLOT_INCLUDE,
      }),
    ]);
    return paginate(items.map(serializeSlot), total, options);
  }

  /** Creates one or many slots; prices default to the consultant's price. */
  async adminCreateSlots(consultantId: string, dto: CreateSlotsDto, actorId: string) {
    const consultant = await this.prisma.consultant.findUnique({
      where: { id: consultantId },
      select: { id: true, price: true },
    });
    if (!consultant) throw new NotFoundException('مشاور پیدا نشد.');
    const rows: Prisma.ConsultationSlotCreateManyInput[] = [];
    const seen = new Set<number>();
    for (const slot of dto.slots) {
      const startsAt = new Date(slot.startsAt);
      if (Number.isNaN(startsAt.getTime())) {
        throw new BadRequestException('زمان شروع نامعتبر است.');
      }
      if (startsAt.getTime() <= Date.now()) {
        throw new BadRequestException('زمان شروع باید در آینده باشد.');
      }
      if (seen.has(startsAt.getTime())) {
        throw new BadRequestException('زمان‌های تکراری در درخواست هست.');
      }
      seen.add(startsAt.getTime());
      rows.push({
        consultantId,
        startsAt,
        durationMinutes: slot.durationMinutes ?? 60,
        format: slot.format ?? ConsultationFormat.ONLINE,
        capacity: slot.capacity ?? 1,
        price: slot.price ?? consultant.price,
        status: ConsultationSlotStatus.OPEN,
      });
    }
    const created = await this.prisma.consultationSlot.createMany({ data: rows, skipDuplicates: true });
    await this.audit.record('consultant.slots_created', {
      userId: actorId,
      entityType: 'consultant',
      entityId: consultantId,
      metadata: { requested: rows.length, created: created.count },
    });
    return { created: created.count };
  }

  async adminUpdateSlot(slotId: string, dto: UpdateSlotDto, actorId: string) {
    const existing = await this.prisma.consultationSlot.findUnique({
      where: { id: slotId },
      include: { _count: { select: { bookings: { where: { status: { in: [...SEAT_STATUSES] } } } } } },
    });
    if (!existing) throw new NotFoundException('زمان مشاوره پیدا نشد.');
    if (dto.capacity !== undefined && dto.capacity < existing._count.bookings) {
      throw new BadRequestException(
        'ظرفیت نمی‌تواند از تعداد رزروهای فعال کمتر باشد.',
      );
    }
    if (dto.startsAt) {
      const startsAt = new Date(dto.startsAt);
      if (Number.isNaN(startsAt.getTime())) {
        throw new BadRequestException('زمان شروع نامعتبر است.');
      }
      const duplicate = await this.prisma.consultationSlot.findFirst({
        where: { consultantId: existing.consultantId, startsAt },
        select: { id: true },
      });
      if (duplicate && duplicate.id !== slotId) {
        throw new ConflictException('برای این مشاور زمان مشابهی وجود دارد.');
      }
    }
    const row = await this.prisma.consultationSlot.update({
      where: { id: slotId },
      data: {
        ...(dto.startsAt ? { startsAt: new Date(dto.startsAt) } : {}),
        ...(dto.durationMinutes !== undefined ? { durationMinutes: dto.durationMinutes } : {}),
        ...(dto.format !== undefined ? { format: dto.format } : {}),
        ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
        ...(dto.price !== undefined ? { price: dto.price } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      },
      include: SLOT_INCLUDE,
    });
    // Closing/cancelling a slot releases the seats of unpaid bookings so
    // students are not stuck with a session that will not happen.
    if (dto.status && dto.status !== ConsultationSlotStatus.OPEN) {
      await this.prisma.consultationBooking.updateMany({
        where: { slotId, status: ConsultationBookingStatus.PENDING },
        data: { status: ConsultationBookingStatus.CANCELED, canceledAt: new Date() },
      });
    }
    await this.audit.record('consultation.slot_updated', {
      userId: actorId,
      entityType: 'consultation_slot',
      entityId: slotId,
      metadata: { status: dto.status, capacity: dto.capacity },
    });
    return serializeSlot(row);
  }

  /** Deletes a slot only while nothing was ever booked on it. */
  async adminDeleteSlot(slotId: string, actorId: string) {
    const bookings = await this.prisma.consultationBooking.count({ where: { slotId } });
    if (bookings > 0) {
      throw new ConflictException('برای این زمان رزرو ثبت شده است؛ وضعیت را به «لغوشده» تغییر بده.');
    }
    await this.prisma.consultationSlot.delete({ where: { id: slotId } });
    await this.audit.record('consultation.slot_deleted', {
      userId: actorId,
      entityType: 'consultation_slot',
      entityId: slotId,
    });
    return { ok: true as const };
  }

  async adminListBookings(query: QueryBookingsDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.ConsultationBookingWhereInput = {};
    if (this.isBookingStatus(query.status)) where.status = query.status;
    if (query.consultantId) where.slot = { consultantId: query.consultantId };
    if (query.userId) where.userId = query.userId;
    const [total, items] = await Promise.all([
      this.prisma.consultationBooking.count({ where }),
      this.prisma.consultationBooking.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
        include: {
          ...BOOKING_INCLUDE,
          user: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } },
        },
      }),
    ]);
    return paginate(
      items.map((booking) => ({
        ...serializeBooking(booking),
        user: booking.user,
      })),
      total,
      options,
    );
  }

  async adminUpdateBooking(id: string, dto: UpdateBookingStatusDto, actorId: string) {
    const existing = await this.prisma.consultationBooking.findUnique({
      where: { id },
      include: { slot: { select: { startsAt: true } } },
    });
    if (!existing) throw new NotFoundException('رزرو پیدا نشد.');
    const transitions: Record<ConsultationBookingStatus, ConsultationBookingStatus[]> = {
      [ConsultationBookingStatus.PENDING]: [
        ConsultationBookingStatus.CONFIRMED,
        ConsultationBookingStatus.CANCELED,
      ],
      [ConsultationBookingStatus.CONFIRMED]: [
        ConsultationBookingStatus.COMPLETED,
        ConsultationBookingStatus.NO_SHOW,
        ConsultationBookingStatus.CANCELED,
      ],
      [ConsultationBookingStatus.COMPLETED]: [],
      [ConsultationBookingStatus.NO_SHOW]: [],
      [ConsultationBookingStatus.CANCELED]: [],
    };
    if (!transitions[existing.status].includes(dto.status)) {
      throw new ConflictException('این تغییر وضعیت مجاز نیست.');
    }
    const row = await this.prisma.consultationBooking.update({
      where: { id },
      data: {
        status: dto.status,
        ...(dto.status === ConsultationBookingStatus.CANCELED ? { canceledAt: new Date() } : {}),
      },
      include: BOOKING_INCLUDE,
    });
    if (dto.status === ConsultationBookingStatus.CANCELED) {
      // Release the linked unpaid order (if any) as well.
      await this.payments.cancelBookingOrder(id, existing.userId).catch(() => undefined);
    }
    await this.audit.record('consultation.status_changed', {
      userId: actorId,
      entityType: 'consultation_booking',
      entityId: id,
      metadata: { status: dto.status },
    });
    return serializeBooking(row);
  }

  /* ------------------------------ helpers ------------------------------ */

  private isBookingStatus(value?: string): value is ConsultationBookingStatus {
    return Object.values(ConsultationBookingStatus).includes(value as ConsultationBookingStatus);
  }
}
