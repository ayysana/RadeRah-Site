import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { AdminSettingsService } from '../admin/admin-settings.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import { faAmount, faDigits, formatJalaliDateTime } from '../common/jalali.js';
import { AuditService } from '../common/audit/audit.service.js';
import { paginate, pageOptions } from '../common/pagination.js';
import {
  ConsultationBookingStatus,
  ConsultationSlotStatus,
  CourseStatus,
  DiscountType,
  EnrollmentStatus,
  OrderStatus,
  PaymentStatus,
  RefundStatus,
  SeminarRegistrationStatus,
  SeminarStatus,
  SpotPlayerLicenseStatus,
} from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { SpotplayerService } from '../spotplayer/spotplayer.service.js';
import {
  PAYMENT_GATEWAY_CLIENT,
  type PaymentGateway,
} from './gateways/payment-gateway.js';
import type {
  CreateOrderDto,
  QueryOrdersDto,
  QueryPaymentsDto,
  RefundPaymentDto,
} from './dto/payment.dto.js';

const ORDER_INCLUDE = {
  items: { orderBy: { createdAt: 'asc' } },
  payments: { orderBy: { createdAt: 'desc' } },
  invoice: true,
} satisfies Prisma.OrderInclude;

const BOOKING_ORDER_INCLUDE = {
  items: { orderBy: { createdAt: 'asc' } },
  payments: { orderBy: { createdAt: 'desc' } },
  invoice: true,
} satisfies Prisma.OrderInclude;

const ORDER_ADMIN_INCLUDE = {
  ...ORDER_INCLUDE,
  user: {
    select: { id: true, firstName: true, lastName: true, phone: true, email: true },
  },
} satisfies Prisma.OrderInclude;

const PAYMENT_ADMIN_INCLUDE = {
  order: {
    select: {
      id: true,
      orderNumber: true,
      userId: true,
      status: true,
      total: true,
      user: {
        select: { id: true, firstName: true, lastName: true, phone: true, email: true },
      },
    },
  },
  refunds: { orderBy: { createdAt: 'desc' } },
} satisfies Prisma.PaymentInclude;

type OrderWithRelations = Prisma.OrderGetPayload<{
  include: typeof ORDER_INCLUDE;
}>;
type OrderAdminRow = Prisma.OrderGetPayload<{
  include: typeof ORDER_ADMIN_INCLUDE;
}>;
type PaymentRow = Prisma.PaymentGetPayload<Record<string, never>>;
type PaymentAdminRow = Prisma.PaymentGetPayload<{
  include: typeof PAYMENT_ADMIN_INCLUDE;
}>;

interface InvoiceItemSnapshot {
  courseId: string | null;
  title: string;
  unitPrice: number;
  quantity: number;
}

function parseDate(value: string | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly audit: AuditService,
    private readonly spotplayer: SpotplayerService,
    private readonly settings: AdminSettingsService,
    private readonly notifications: NotificationService,
    @Inject(PAYMENT_GATEWAY_CLIENT)
    private readonly gateway: PaymentGateway,
  ) {}

  /** Default enrollment validity from system settings (null = no expiry). */
  private async defaultExpiry(): Promise<Date | null> {
    const days = await this.settings.get<number>('enrollment.defaultExpiryDays');
    return days > 0 ? new Date(Date.now() + days * 86_400_000) : null;
  }

  /* ============================== status ============================== */

  status() {
    const enabled = this.isPaymentEnabled();
    const gateway = this.config.get('PAYMENT_GATEWAY', { infer: true });
    return {
      enabled,
      gateway: enabled ? gateway : 'none',
      currency: 'IRT',
    };
  }

  /* ============================== orders ============================== */

  /**
   * Public checkout preview of a discount code (Phase 13): the computed
   * discount for a given amount, without claiming any usage. Errors are the
   * same Persian messages the order endpoint produces.
   */
  async previewDiscount(rawCode: string, amount: number) {
    const { row, amount: discount } = await this.validateDiscount(
      rawCode,
      Math.max(Math.floor(amount), 0),
    );
    return {
      code: row.code,
      type: row.type,
      value: row.value,
      discount,
      total: Math.max(Math.floor(amount) - discount, 0),
    };
  }

  async createOrder(
    userId: string,
    dto: CreateOrderDto,
    rawIdempotencyKey?: string,
  ) {
    const idempotencyKey = this.normalizeIdempotencyKey(rawIdempotencyKey);
    if (idempotencyKey) {
      const existing = await this.prisma.order.findUnique({
        where: { idempotencyKey },
        include: ORDER_INCLUDE,
      });
      if (existing) {
        if (existing.userId !== userId) {
          throw new ConflictException('کلید یکتای سفارش قبلاً استفاده شده است.');
        }
        return this.serializeOrder(existing);
      }
    }

    const courseIds = [...new Set(dto.courseIds.map((id) => id.trim()).filter(Boolean))];
    if (courseIds.length === 0) {
      throw new BadRequestException('حداقل یک دوره باید انتخاب شود.');
    }

    const courses = await this.prisma.course.findMany({
      where: { id: { in: courseIds }, status: CourseStatus.PUBLISHED },
      select: { id: true, title: true, price: true, slug: true },
    });
    if (courses.length !== courseIds.length) {
      throw new NotFoundException(
        'یکی از دوره‌های انتخاب‌شده یافت نشد یا در حال حاضر منتشر نشده است.',
      );
    }

    const activeEnrollments = await this.prisma.enrollment.findMany({
      where: {
        userId,
        courseId: { in: courseIds },
        status: EnrollmentStatus.ACTIVE,
      },
      select: { courseId: true },
    });
    if (activeEnrollments.length > 0) {
      throw new ConflictException(
        'در حال حاضر در یکی از دوره‌های انتخابی ثبت‌نام کرده‌ای.',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { firstName: true, lastName: true, phone: true, email: true },
    });

    const subtotal = courses.reduce((sum, course) => sum + course.price, 0);
    const discountRow = dto.discountCode
      ? await this.validateDiscount(dto.discountCode.trim(), subtotal)
      : null;
    const discount = discountRow ? discountRow.amount : 0;
    const total = Math.max(subtotal - discount, 0);
    const orderNumber = await this.generateOrderNumber();
    const ttlMinutes = this.config.get('PAYMENT_ORDER_TTL_MINUTES', { infer: true });
    const expiresAt =
      total > 0 ? new Date(Date.now() + ttlMinutes * 60_000) : null;
    const items: InvoiceItemSnapshot[] = courses.map((course) => ({
      courseId: course.id,
      title: course.title,
      unitPrice: course.price,
      quantity: 1,
    }));

    const defaultExpiry = await this.defaultExpiry();
    const createdId = await this.prisma.$transaction(async (tx) => {
      if (discountRow) {
        await this.claimDiscount(tx, discountRow.row);
      }
      const created = await tx.order.create({
        data: {
          orderNumber,
          userId,
          status: total === 0 ? OrderStatus.PAID : OrderStatus.PENDING,
          subtotal,
          discount,
          total,
          currency: 'IRT',
          idempotencyKey,
          discountCodeId: discountRow?.row.id ?? null,
          discountCodeCode: discountRow?.row.code ?? null,
          paidAt: total === 0 ? new Date() : null,
          expiresAt,
          items: {
            create: courses.map((course) => ({
              courseId: course.id,
              title: course.title,
              unitPrice: course.price,
              quantity: 1,
            })),
          },
        },
        include: ORDER_INCLUDE,
      });

      // A zero-total order (free course) completes immediately: grant access
      // and issue the invoice inside the same transaction.
      if (total === 0) {
        for (const course of courses) {
          await tx.enrollment.upsert({
            where: { userId_courseId: { userId, courseId: course.id } },
            create: {
              userId,
              courseId: course.id,
              status: EnrollmentStatus.ACTIVE,
              source: 'PURCHASE',
              expiresAt: defaultExpiry,
            },
            update: { status: EnrollmentStatus.ACTIVE, source: 'PURCHASE' },
          });
        }
        await tx.invoice.create({
          data: {
            orderId: created.id,
            invoiceNumber: `INV-${orderNumber}`,
            snapshot: this.buildInvoiceSnapshot({
              orderNumber,
              user,
              items,
              subtotal,
              discount,
              total,
              payment: null,
            }) as unknown as Prisma.InputJsonValue,
          },
        });
      }
      return created.id;
    });

    // Re-read so the response reflects rows created inside the transaction
    // (e.g. the invoice of a zero-total order).
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: createdId },
      include: ORDER_INCLUDE,
    });

    if (total === 0) {
      for (const course of courses) {
        await this.safeEnsureLicense(userId, course.id);
      }
    }

    await this.audit.record('order.created', {
      userId,
      entityType: 'order',
      entityId: order.id,
      metadata: { orderNumber, total, courseIds },
    });

    return this.serializeOrder(order);
  }

  /* ==================== Phase 12: consultation bookings ==================== */

  /**
   * Reserves a consultation slot for a student. Creates a PENDING booking
   * (consuming one seat of the slot capacity while the order is payable)
   * and a single-item order. A zero-priced slot confirms immediately.
   */
  async createConsultationOrder(
    userId: string,
    input: { slotId: string; grade?: string; note?: string },
    rawIdempotencyKey?: string,
  ) {
    const idempotencyKey = this.normalizeIdempotencyKey(rawIdempotencyKey);
    if (idempotencyKey) {
      const existing = await this.prisma.order.findUnique({
        where: { idempotencyKey },
        include: BOOKING_ORDER_INCLUDE,
      });
      if (existing) {
        if (existing.userId !== userId) {
          throw new ConflictException('کلید یکتای سفارش قبلاً استفاده شده است.');
        }
        const booking = await this.prisma.consultationBooking.findFirst({
          where: { userId, slotId: input.slotId },
        });
        return { booking: booking ?? null, order: this.serializeOrder(existing) };
      }
    }

    const slot = await this.prisma.consultationSlot.findUnique({
      where: { id: input.slotId },
      include: { consultant: true },
    });
    if (!slot) throw new NotFoundException('زمان مشاوره پیدا نشد.');
    if (slot.consultant.isActive === false) {
      throw new BadRequestException('این مشاور در حال حاضر فعال نیست.');
    }
    if (slot.status !== ConsultationSlotStatus.OPEN) {
      throw new BadRequestException('این زمان توسط مشاور بسته شده است.');
    }
    if (slot.startsAt.getTime() <= Date.now()) {
      throw new BadRequestException('زمان این جلسه گذشته است؛ زمان دیگری انتخاب کن.');
    }
    const existingBooking = await this.prisma.consultationBooking.findFirst({
      where: {
        userId,
        slotId: slot.id,
        status: { in: [ConsultationBookingStatus.PENDING, ConsultationBookingStatus.CONFIRMED] },
      },
    });
    if (existingBooking) {
      throw new ConflictException('تو همین زمان را رزرو کرده‌ای؛ وضعیت آن را در داشبورد ببین.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { firstName: true, lastName: true, phone: true, email: true },
    });
    const subtotal = slot.price;
    const total = Math.max(subtotal, 0);
    const title = `جلسهٔ مشاوره با ${slot.consultant.name} — ${formatJalaliDateTime(slot.startsAt)}`;
    const orderNumber = await this.generateOrderNumber();
    const ttlMinutes = this.config.get('PAYMENT_ORDER_TTL_MINUTES', { infer: true });
    const expiresAt = total > 0 ? new Date(Date.now() + ttlMinutes * 60_000) : null;

    const { bookingId, orderId } = await this.prisma.$transaction(async (tx) => {
      // Serialize concurrent bookings of the same slot, then re-check the
      // capacity inside the transaction (row lock, see audit cb202e5).
      await tx.$queryRaw`SELECT "id" FROM "consultation_slots" WHERE "id" = ${slot.id} FOR UPDATE`;
      const taken = await tx.consultationBooking.count({
        where: {
          slotId: slot.id,
          status: {
            in: [ConsultationBookingStatus.PENDING, ConsultationBookingStatus.CONFIRMED],
          },
        },
      });
      if (taken >= slot.capacity) {
        throw new ConflictException('ظرفیت این زمان در همین لحظه تکمیل شد؛ زمان دیگری انتخاب کن.');
      }
      const booking = await tx.consultationBooking.create({
        data: {
          userId,
          slotId: slot.id,
          status: total === 0 ? ConsultationBookingStatus.CONFIRMED : ConsultationBookingStatus.PENDING,
          grade: input.grade?.trim().slice(0, 40) || null,
          note: input.note?.trim().slice(0, 1000) || null,
        },
      });
      const order = await tx.order.create({
        data: {
          orderNumber,
          userId,
          status: total === 0 ? OrderStatus.PAID : OrderStatus.PENDING,
          subtotal,
          discount: 0,
          total,
          currency: 'IRT',
          idempotencyKey,
          paidAt: total === 0 ? new Date() : null,
          expiresAt,
          items: {
            create: {
              consultationBookingId: booking.id,
              title,
              unitPrice: slot.price,
              quantity: 1,
            },
          },
        },
      });
      if (total === 0) {
        await tx.invoice.create({
          data: {
            orderId: order.id,
            invoiceNumber: `INV-${orderNumber}`,
            snapshot: this.buildInvoiceSnapshot({
              orderNumber,
              user,
              items: [{ courseId: null, title, unitPrice: slot.price, quantity: 1 }],
              subtotal,
              discount: 0,
              total,
              payment: null,
            }) as unknown as Prisma.InputJsonValue,
          },
        });
      }
      return { bookingId: booking.id, orderId: order.id };
    });

    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: BOOKING_ORDER_INCLUDE,
    });
    const booking = await this.prisma.consultationBooking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { slot: { include: { consultant: true } } },
    });

    await this.audit.record('consultation.booked', {
      userId,
      entityType: 'consultation_booking',
      entityId: booking.id,
      metadata: { slotId: slot.id, orderNumber, total },
    });
    if (booking.status === ConsultationBookingStatus.CONFIRMED) {
      await this.safeNotify(
        'consultation.booked',
        userId,
        { session: title },
        'consultation_booking',
        booking.id,
      );
    }

    return { booking, order: this.serializeOrder(order) };
  }

  /** Cancels a student's own unpaid booking together with its order. */
  async cancelBookingOrder(bookingId: string, userId: string) {
    const item = await this.prisma.orderItem.findUnique({
      where: { consultationBookingId: bookingId },
      select: { orderId: true },
    });
    if (item && item.orderId) {
      const order = await this.prisma.order.findFirst({
        where: { id: item.orderId, userId },
        select: { id: true },
      });
      if (order) {
        await this.cancelOrder(userId, order.id);
      }
    }
  }

  /* ====================== Phase 12: seminar registration ====================== */

  /**
   * Registers a student for a seminar. Mirrors consultation bookings: a
   * PENDING registration holds one seat while the order is payable and a
   * zero-total order confirms immediately.
   */
  async createSeminarOrder(userId: string, seminarId: string, rawIdempotencyKey?: string) {
    const idempotencyKey = this.normalizeIdempotencyKey(rawIdempotencyKey);
    if (idempotencyKey) {
      const existing = await this.prisma.order.findUnique({
        where: { idempotencyKey },
        include: BOOKING_ORDER_INCLUDE,
      });
      if (existing) {
        if (existing.userId !== userId) {
          throw new ConflictException('کلید یکتای سفارش قبلاً استفاده شده است.');
        }
        const registration = await this.prisma.seminarRegistration.findFirst({
          where: { userId, seminarId },
        });
        return { registration: registration ?? null, order: this.serializeOrder(existing) };
      }
    }

    const seminar = await this.prisma.seminar.findUnique({ where: { id: seminarId } });
    if (!seminar) throw new NotFoundException('سمینار پیدا نشد.');
    if (seminar.status !== SeminarStatus.PUBLISHED) {
      throw new BadRequestException('ثبت‌نام در این سمینار باز نیست.');
    }
    if (seminar.endsAt.getTime() <= Date.now()) {
      throw new BadRequestException('این سمینار پایان یافته است.');
    }
    const existingRegistration = await this.prisma.seminarRegistration.findFirst({
      where: {
        userId,
        seminarId: seminar.id,
        status: {
          in: [SeminarRegistrationStatus.PENDING, SeminarRegistrationStatus.CONFIRMED],
        },
      },
    });
    if (existingRegistration) {
      throw new ConflictException('تو در این سمینار ثبت‌نام کرده‌ای؛ وضعیت آن را در داشبورد ببین.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { firstName: true, lastName: true, phone: true, email: true },
    });
    const subtotal = seminar.price;
    const total = Math.max(subtotal, 0);
    const title = `سمینار ${seminar.title} — ${formatJalaliDateTime(seminar.startsAt)}`;
    const orderNumber = await this.generateOrderNumber();
    const ttlMinutes = this.config.get('PAYMENT_ORDER_TTL_MINUTES', { infer: true });
    const expiresAt = total > 0 ? new Date(Date.now() + ttlMinutes * 60_000) : null;

    const { registrationId, orderId } = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "seminars" WHERE "id" = ${seminar.id} FOR UPDATE`;
      const taken = await tx.seminarRegistration.count({
        where: {
          seminarId: seminar.id,
          status: {
            in: [SeminarRegistrationStatus.PENDING, SeminarRegistrationStatus.CONFIRMED],
          },
        },
      });
      if (taken >= seminar.capacity) {
        throw new ConflictException('ظرفیت این سمینار تکمیل است.');
      }
      const registration = await tx.seminarRegistration.create({
        data: {
          userId,
          seminarId: seminar.id,
          status: total === 0 ? SeminarRegistrationStatus.CONFIRMED : SeminarRegistrationStatus.PENDING,
        },
      });
      const order = await tx.order.create({
        data: {
          orderNumber,
          userId,
          status: total === 0 ? OrderStatus.PAID : OrderStatus.PENDING,
          subtotal,
          discount: 0,
          total,
          currency: 'IRT',
          idempotencyKey,
          paidAt: total === 0 ? new Date() : null,
          expiresAt,
          items: {
            create: {
              seminarRegistrationId: registration.id,
              title,
              unitPrice: seminar.price,
              quantity: 1,
            },
          },
        },
      });
      if (total === 0) {
        await tx.invoice.create({
          data: {
            orderId: order.id,
            invoiceNumber: `INV-${orderNumber}`,
            snapshot: this.buildInvoiceSnapshot({
              orderNumber,
              user,
              items: [{ courseId: null, title, unitPrice: seminar.price, quantity: 1 }],
              subtotal,
              discount: 0,
              total,
              payment: null,
            }) as unknown as Prisma.InputJsonValue,
          },
        });
      }
      return { registrationId: registration.id, orderId: order.id };
    });

    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: BOOKING_ORDER_INCLUDE,
    });
    const registration = await this.prisma.seminarRegistration.findUniqueOrThrow({
      where: { id: registrationId },
      include: { seminar: true },
    });

    await this.audit.record('seminar.registered', {
      userId,
      entityType: 'seminar_registration',
      entityId: registration.id,
      metadata: { seminarId: seminar.id, orderNumber, total },
    });
    if (registration.status === SeminarRegistrationStatus.CONFIRMED) {
      await this.safeNotify(
        'seminar.registered',
        userId,
        { seminarTitle: seminar.title, seminarTime: formatJalaliDateTime(seminar.startsAt) },
        'seminar_registration',
        registration.id,
      );
    }

    return { registration, order: this.serializeOrder(order) };
  }

  /** Cancels a student's own unpaid seminar registration with its order. */
  async cancelSeminarOrder(registrationId: string, userId: string) {
    const registration = await this.prisma.seminarRegistration.findFirst({
      where: { id: registrationId, userId },
      select: { id: true },
    });
    if (!registration) throw new NotFoundException('ثبت‌نام پیدا نشد.');
    const item = await this.prisma.orderItem.findUnique({
      where: { seminarRegistrationId: registration.id },
      select: { orderId: true },
    });
    if (item?.orderId) {
      const order = await this.prisma.order.findFirst({
        where: { id: item.orderId, userId },
        select: { id: true },
      });
      if (order) {
        await this.cancelOrder(userId, order.id);
      }
    }
  }

  async listMyOrders(userId: string, query: QueryOrdersDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.OrderWhereInput = { userId };
    if (query.status && this.isOrderStatus(query.status)) {
      where.status = query.status;
    }
    const [total, items] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
        include: ORDER_INCLUDE,
      }),
    ]);
    return paginate(items.map((order) => this.serializeOrder(order)), total, options);
  }

  async getOrder(userId: string, role: string, id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: ORDER_INCLUDE,
    });
    if (!order) throw new NotFoundException('سفارش یافت نشد.');
    const isAdmin = role === 'ADMIN' || role === 'SUPERADMIN';
    if (order.userId !== userId && !isAdmin) {
      throw new NotFoundException('سفارش یافت نشد.');
    }
    return this.serializeOrder(order);
  }

  async cancelOrder(userId: string, id: string) {
    const order = await this.prisma.order.findFirst({
      where: { id, userId },
      include: ORDER_INCLUDE,
    });
    if (!order) throw new NotFoundException('سفارش یافت نشد.');
    if (order.status === OrderStatus.PAID) {
      throw new ConflictException('سفارش پرداخت‌شده قابل لغو نیست.');
    }
    if (order.status === OrderStatus.REFUNDED) {
      throw new ConflictException('سفارش بازگشت‌خورده قابل لغو نیست.');
    }
    if (order.status === OrderStatus.CANCELED) {
      return this.serializeOrder(order);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.payment.updateMany({
        where: { orderId: order.id, status: PaymentStatus.INITIATED },
        data: { status: PaymentStatus.CANCELED, errorMessage: 'order_canceled' },
      });
      await this.releaseOrderItems(tx, order, { includeConfirmed: false });
      if (order.discountCodeId) {
        await this.releaseDiscount(tx, order.discountCodeId);
      }
      return tx.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.CANCELED },
        include: ORDER_INCLUDE,
      });
    });
    await this.audit.record('order.canceled', {
      userId,
      entityType: 'order',
      entityId: order.id,
    });
    return this.serializeOrder(updated);
  }

  /* ============================== payments ============================== */

  async initiatePayment(
    userId: string,
    orderId: string,
    rawIdempotencyKey?: string,
  ) {
    if (!this.isPaymentEnabled()) {
      throw new ServiceUnavailableException(
        'درگاه پرداخت هنوز فعال نشده است. به‌زودی امکان پرداخت آنلاین فراهم می‌شود.',
      );
    }

    const idempotencyKey = this.normalizeIdempotencyKey(rawIdempotencyKey);
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: ORDER_INCLUDE,
    });
    if (!order) throw new NotFoundException('سفارش یافت نشد.');
    if (order.status === OrderStatus.PAID) {
      throw new ConflictException('این سفارش قبلاً پرداخت شده است.');
    }
    if (
      order.status === OrderStatus.CANCELED ||
      order.status === OrderStatus.REFUNDED
    ) {
      throw new BadRequestException('این سفارش قابل پرداخت نیست.');
    }
    if (order.expiresAt && order.expiresAt.getTime() < Date.now()) {
      await this.prisma.$transaction(async (tx) => {
        await this.releaseOrderItems(tx, order, { includeConfirmed: false });
        if (order.discountCodeId) {
          await this.releaseDiscount(tx, order.discountCodeId);
        }
        await tx.order.update({
          where: { id: order.id },
          data: { status: OrderStatus.FAILED },
        });
      });
      throw new BadRequestException(
        'مهلت پرداخت این سفارش تمام شده است؛ لطفاً سفارش جدیدی ایجاد کن.',
      );
    }
    if (order.total <= 0) {
      throw new BadRequestException('این سفارش نیازی به پرداخت ندارد.');
    }

    if (idempotencyKey) {
      const existing = await this.prisma.payment.findUnique({
        where: { idempotencyKey },
      });
      if (existing) {
        if (existing.orderId !== order.id) {
          throw new ConflictException('کلید یکتای پرداخت قبلاً برای سفارش دیگری استفاده شده است.');
        }
        if (
          existing.status === PaymentStatus.INITIATED &&
          existing.redirectUrl &&
          existing.authority
        ) {
          return {
            paymentId: existing.id,
            authority: existing.authority,
            redirectUrl: existing.redirectUrl,
            amount: existing.amount,
          };
        }
        // A failed attempt released its key so the customer can retry.
        if (existing.status === PaymentStatus.FAILED) {
          await this.prisma.payment.update({
            where: { id: existing.id },
            data: { idempotencyKey: null },
          });
        }
      }
    }

    const gateway = this.gateway;
    const baseUrl = this.config
      .get('PAYMENT_CALLBACK_BASE_URL', { infer: true })
      .replace(/\/+$/, '');
    const callbackUrl = `${baseUrl}/api/v1/payments/callback/${gateway.name}`;

    const payment = await this.prisma.payment.create({
      data: {
        orderId: order.id,
        gateway: gateway.name,
        amount: order.total,
        status: PaymentStatus.INITIATED,
        idempotencyKey,
      },
    });

    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { phone: true, email: true },
      });
      const created = await gateway.createPayment({
        orderId: order.id,
        orderNumber: order.orderNumber,
        amount: order.total,
        description: `پرداخت سفارش ${order.orderNumber} — رَدِ راه`,
        callbackUrl,
        mobile: user?.phone ?? undefined,
        email: user?.email ?? undefined,
      });
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: { authority: created.authority, redirectUrl: created.redirectUrl },
      });
      await this.prisma.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.PENDING, paymentMethod: gateway.name },
      });
      await this.audit.record('payment.initiated', {
        userId,
        entityType: 'payment',
        entityId: payment.id,
        metadata: { orderId: order.id, amount: order.total, gateway: gateway.name },
      });
      return {
        paymentId: payment.id,
        authority: created.authority,
        redirectUrl: created.redirectUrl,
        amount: order.total,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message.slice(0, 500) : 'gateway_error';
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.FAILED,
          errorCode: 'gateway_error',
          errorMessage: message,
        },
      });
      this.logger.warn(
        `Payment initiation failed for order=${order.orderNumber}: ${message}`,
      );
      throw new BadGatewayException(
        'اتصال به درگاه پرداخت ناموفق بود. لطفاً چند دقیقه بعد دوباره تلاش کن.',
      );
    }
  }

  /**
   * Handles the browser redirect from the gateway. Idempotent: repeated
   * callbacks for an already-verified payment return the success result
   * without re-verifying or re-granting access. The amount is always read
   * from the stored Payment row — never from the callback query.
   */
  async handleCallback(
    gatewayName: string,
    query: Record<string, unknown>,
  ): Promise<string> {
    const gateway = this.gateway;
    if (gateway.name !== gatewayName) {
      return this.buildResultUrl({ status: 'failed', reason: 'gateway_mismatch' });
    }

    const parsed = gateway.parseCallback(query);
    if (!parsed.authority) {
      return this.buildResultUrl({ status: 'failed', reason: 'missing_authority' });
    }

    const payment = await this.prisma.payment.findUnique({
      where: { authority: parsed.authority },
      include: { order: { include: { items: true } } },
    });
    if (!payment) {
      return this.buildResultUrl({ status: 'failed', reason: 'not_found' });
    }
    const orderNumber = payment.order.orderNumber;

    if (payment.status === PaymentStatus.VERIFIED) {
      return this.buildResultUrl({
        status: 'success',
        order: orderNumber,
        ref: payment.refId ?? undefined,
      });
    }
    if (payment.status !== PaymentStatus.INITIATED) {
      return this.buildResultUrl({
        status: 'failed',
        order: orderNumber,
        reason: 'already_finalized',
      });
    }
    // A payment attempt on an order that is already PAID (a second checkout
    // window) is NOT short-circuited here: the gateway must be asked whether
    // money was actually taken. A verified duplicate is kept as VERIFIED and
    // flagged for an administrative refund (see the transaction below).

    if (parsed.canceled) {
      await this.failPayment(
        payment,
        payment.order.userId,
        'callback_canceled',
        'پرداخت توسط کاربر لغو شد.',
      );
      return this.buildResultUrl({
        status: 'failed',
        order: orderNumber,
        reason: 'canceled',
      });
    }

    let result;
    try {
      result = await gateway.verifyPayment({
        authority: parsed.authority,
        amount: payment.amount,
        orderNumber,
      });
    } catch (error) {
      // A network failure does not prove the payment failed — leave the
      // attempt INITIATED so the gateway's retry callback can verify it.
      this.logger.warn(
        `Payment verification unreachable for ${orderNumber}: ${String(error)}`,
      );
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: { errorMessage: 'verify_unreachable' },
      });
      return this.buildResultUrl({
        status: 'failed',
        order: orderNumber,
        reason: 'verify_unreachable',
      });
    }

    if (!result.ok) {
      await this.failPayment(
        payment,
        payment.order.userId,
        result.code ?? 'verify_failed',
        result.message ?? 'تأیید پرداخت ناموفق بود.',
      );
      return this.buildResultUrl({
        status: 'failed',
        order: orderNumber,
        reason: 'verify_failed',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payment.order.userId },
      select: { firstName: true, lastName: true, phone: true, email: true },
    });

    const defaultExpiry = await this.defaultExpiry();
    const outcome = await this.prisma.$transaction(async (tx) => {
      // Atomic compare-and-set: the UPDATE takes the row lock, so a second
      // concurrent callback for the same payment blocks and then matches
      // zero rows once the first caller has committed. Exactly one caller
      // ever proceeds past this point, so access and invoices are never
      // granted twice (the previous read-then-write check raced under
      // READ COMMITTED isolation).
      const claimed = await tx.payment.updateMany({
        where: { id: payment.id, status: PaymentStatus.INITIATED },
        data: {
          status: PaymentStatus.VERIFIED,
          refId: result.refId ?? null,
          verifiedAt: new Date(),
          callbackPayload: this.safeCallbackPayload(query),
        },
      });
      if (claimed.count !== 1) {
        return 'already_finalized' as const;
      }

      // The money was really taken, but the order is no longer payable —
      // it was paid through another attempt (duplicate charge) or was
      // canceled/expired while the customer was on the gateway page. The
      // payment stays VERIFIED (it is a real transaction) and is flagged so
      // an administrator refunds it; nothing is granted for it.
      const orderNow = await tx.order.findUnique({ where: { id: payment.orderId } });
      if (!orderNow || orderNow.status !== OrderStatus.PENDING) {
        await tx.payment.update({
          where: { id: payment.id },
          data: { errorCode: 'order_not_payable_needs_refund' },
        });
        await tx.auditLog.create({
          data: {
            action:
              orderNow?.status === OrderStatus.PAID
                ? 'payment.duplicate_needs_refund'
                : 'payment.orphaned_needs_refund',
            entityType: 'payment',
            entityId: payment.id,
            metadata: {
              orderId: payment.orderId,
              amount: payment.amount,
              gateway: gateway.name,
              orderStatus: orderNow?.status ?? 'missing',
            },
          },
        });
        return 'needs_refund' as const;
      }

      await tx.order.update({
        where: { id: payment.orderId },
        data: {
          status: OrderStatus.PAID,
          paidAt: new Date(),
          paymentMethod: gateway.name,
        },
      });
      for (const item of payment.order.items) {
        if (item.courseId) {
          await tx.enrollment.upsert({
            where: {
              userId_courseId: {
                userId: payment.order.userId,
                courseId: item.courseId,
              },
            },
            create: {
              userId: payment.order.userId,
              courseId: item.courseId,
              status: EnrollmentStatus.ACTIVE,
              source: 'PURCHASE',
              expiresAt: defaultExpiry,
            },
            update: { status: EnrollmentStatus.ACTIVE, source: 'PURCHASE' },
          });
          continue;
        }
        // Phase 12: paid consultation bookings and seminar seats confirm now.
        if (item.consultationBookingId) {
          await tx.consultationBooking.updateMany({
            where: {
              id: item.consultationBookingId,
              userId: payment.order.userId,
              status: ConsultationBookingStatus.PENDING,
            },
            data: { status: ConsultationBookingStatus.CONFIRMED },
          });
        }
        if (item.seminarRegistrationId) {
          await tx.seminarRegistration.updateMany({
            where: {
              id: item.seminarRegistrationId,
              userId: payment.order.userId,
              status: SeminarRegistrationStatus.PENDING,
            },
            data: { status: SeminarRegistrationStatus.CONFIRMED },
          });
        }
      }
      await tx.invoice.upsert({
        where: { orderId: payment.orderId },
        create: {
          orderId: payment.orderId,
          invoiceNumber: `INV-${orderNumber}`,
          snapshot: this.buildInvoiceSnapshot({
            orderNumber,
            user,
            items: payment.order.items.map((item) => ({
              courseId: item.courseId,
              title: item.title,
              unitPrice: item.unitPrice,
              quantity: item.quantity,
            })),
            subtotal: payment.order.subtotal,
            discount: payment.order.discount,
            total: payment.order.total,
            payment: {
              gateway: gateway.name,
              refId: result.refId ?? null,
              verifiedAt: new Date().toISOString(),
            },
          }) as unknown as Prisma.InputJsonValue,
        },
        update: {},
      });
      return 'paid' as const;
    });

    if (outcome === 'needs_refund') {
      return this.buildResultUrl({
        status: 'failed',
        order: orderNumber,
        reason: 'duplicate_payment',
      });
    }

    if (outcome === 'paid') {
      for (const item of payment.order.items) {
        if (item.courseId) {
          await this.safeEnsureLicense(payment.order.userId, item.courseId);
        }
      }
      await this.audit.record('payment.verified', {
        userId: payment.order.userId,
        entityType: 'payment',
        entityId: payment.id,
        metadata: {
          orderId: payment.orderId,
          amount: payment.amount,
          gateway: gateway.name,
        },
      });
      await this.notifyPaymentSuccess(payment, orderNumber, result.refId ?? null);
    }

    return this.buildResultUrl({
      status: 'success',
      order: orderNumber,
      ref: result.refId ?? undefined,
    });
  }

  /**
   * Purchase receipt (SMS) and access instructions (e-mail per course).
   * Delivery failures never affect the paid order.
   */
  private async notifyPaymentSuccess(
    payment: { id: string; amount: number; order: { userId: string; items: Array<{ courseId: string | null; consultationBookingId: string | null; seminarRegistrationId: string | null; title: string }> } },
    orderNumber: string,
    refId: string | null,
  ): Promise<void> {
    try {
      await this.notifications.enqueueAndDispatch({
        templateKey: 'payment.success',
        userId: payment.order.userId,
        variables: { amount: faAmount(payment.amount), orderNumber, refId: refId ?? '—' },
        entityType: 'payment',
        entityId: payment.id,
      });
      for (const item of payment.order.items) {
        if (item.courseId) {
          await this.notifications.enqueueAndDispatch({
            templateKey: 'course.access',
            userId: payment.order.userId,
            variables: {
              courseTitle: item.title,
              expiry: '',
              deviceLimit: faDigits(this.config.get('SPOTPLAYER_DEVICE_LIMIT', { infer: true })),
            },
            entityType: 'payment',
            entityId: payment.id,
          });
        } else if (item.consultationBookingId) {
          await this.safeNotify(
            'consultation.booked',
            payment.order.userId,
            { session: item.title },
            'payment',
            payment.id,
          );
        } else if (item.seminarRegistrationId) {
          await this.safeNotify(
            'seminar.registered',
            payment.order.userId,
            { seminarTitle: item.title, seminarTime: item.title },
            'payment',
            payment.id,
          );
        }
      }
    } catch (error) {
      this.logger.warn(`Payment notification failed: ${String(error)}`);
    }
  }

  async listMyPayments(userId: string) {
    const payments = await this.prisma.payment.findMany({
      where: { order: { userId } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        order: { select: { id: true, orderNumber: true, status: true, total: true } },
      },
    });
    return payments.map((payment) => ({
      ...this.serializePayment(payment),
      order: payment.order,
    }));
  }

  /* ============================== invoices ============================== */

  async listMyInvoices(userId: string) {
    const invoices = await this.prisma.invoice.findMany({
      where: { order: { userId } },
      orderBy: { issuedAt: 'desc' },
      take: 100,
      include: {
        order: { select: { id: true, orderNumber: true, status: true, total: true } },
      },
    });
    return invoices.map((invoice) => ({
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      issuedAt: invoice.issuedAt,
      order: invoice.order,
      snapshot: invoice.snapshot,
    }));
  }

  async getInvoice(userId: string, role: string, orderId: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { orderId },
      include: {
        order: {
          select: { id: true, orderNumber: true, userId: true, status: true, total: true },
        },
      },
    });
    if (!invoice) throw new NotFoundException('فاکتوری برای این سفارش صادر نشده است.');
    const isAdmin = role === 'ADMIN' || role === 'SUPERADMIN';
    if (invoice.order.userId !== userId && !isAdmin) {
      throw new NotFoundException('فاکتور یافت نشد.');
    }
    return {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      issuedAt: invoice.issuedAt,
      orderId: invoice.orderId,
      orderNumber: invoice.order.orderNumber,
      snapshot: invoice.snapshot,
    };
  }

  /* ============================== admin ============================== */

  async adminListOrders(query: QueryOrdersDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.OrderWhereInput = {};
    if (query.status && this.isOrderStatus(query.status)) {
      where.status = query.status;
    }
    if (query.userId) where.userId = query.userId;
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { orderNumber: { contains: search, mode: 'insensitive' } },
        { user: { phone: { contains: search } } },
        { user: { email: { contains: search, mode: 'insensitive' } } },
        { user: { firstName: { contains: search, mode: 'insensitive' } } },
        { user: { lastName: { contains: search, mode: 'insensitive' } } },
      ];
    }
    const from = parseDate(query.from);
    const to = parseDate(query.to);
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: from } : {}),
        ...(to ? { lte: to } : {}),
      };
    }
    const [total, items] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
        include: ORDER_ADMIN_INCLUDE,
      }),
    ]);
    return paginate(items.map((order) => this.serializeAdminOrder(order)), total, options);
  }

  async adminGetOrder(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: ORDER_ADMIN_INCLUDE,
    });
    if (!order) throw new NotFoundException('سفارش یافت نشد.');
    return this.serializeAdminOrder(order);
  }

  async adminListPayments(query: QueryPaymentsDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.PaymentWhereInput = {};
    if (query.status && this.isPaymentStatus(query.status)) {
      where.status = query.status;
    }
    if (query.gateway) where.gateway = query.gateway;
    if (query.userId) where.order = { userId: query.userId };
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { authority: { contains: search, mode: 'insensitive' } },
        { refId: { contains: search, mode: 'insensitive' } },
        { order: { orderNumber: { contains: search, mode: 'insensitive' } } },
        { order: { user: { phone: { contains: search } } } },
      ];
    }
    const from = parseDate(query.from);
    const to = parseDate(query.to);
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: from } : {}),
        ...(to ? { lte: to } : {}),
      };
    }
    const [total, items] = await Promise.all([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
        include: PAYMENT_ADMIN_INCLUDE,
      }),
    ]);
    return paginate(items.map((payment) => this.serializeAdminPayment(payment)), total, options);
  }

  async refundPayment(
    paymentId: string,
    dto: RefundPaymentDto,
    actorId: string,
  ) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { order: { include: { items: true } } },
    });
    if (!payment) throw new NotFoundException('پرداخت یافت نشد.');
    if (payment.status !== PaymentStatus.VERIFIED) {
      throw new BadRequestException(
        'فقط پرداخت‌های تأییدشده قابل بازگشت وجه هستند.',
      );
    }
    const amount = dto.amount ?? payment.amount;
    if (amount <= 0 || amount > payment.amount) {
      throw new BadRequestException('مبلغ بازگشت وجه نامعتبر است.');
    }
    const revokeAccess = dto.revokeAccess ?? true;
    const courseIds = payment.order.items
      .map((item) => item.courseId)
      .filter((id): id is string => Boolean(id));

    const licenses = revokeAccess && courseIds.length
      ? await this.prisma.spotPlayerLicense.findMany({
          where: {
            userId: payment.order.userId,
            courseId: { in: courseIds },
            status: SpotPlayerLicenseStatus.ACTIVE,
          },
          select: { id: true },
        })
      : [];

    await this.prisma.$transaction(async (tx) => {
      // Atomic guard against two concurrent refunds of the same payment.
      const claimed = await tx.payment.updateMany({
        where: { id: paymentId, status: PaymentStatus.VERIFIED },
        data: { status: PaymentStatus.REFUNDED },
      });
      if (claimed.count !== 1) {
        throw new ConflictException('این پرداخت قبلاً بازگشت زده شده است.');
      }
      await tx.refund.create({
        data: {
          paymentId,
          amount,
          reason: dto.reason ?? null,
          status: RefundStatus.COMPLETED,
          requestedById: actorId,
        },
      });
      await tx.order.update({
        where: { id: payment.orderId },
        data: { status: OrderStatus.REFUNDED },
      });
      if (revokeAccess && courseIds.length) {
        await tx.enrollment.updateMany({
          where: {
            userId: payment.order.userId,
            courseId: { in: courseIds },
            source: 'PURCHASE',
          },
          data: { status: EnrollmentStatus.REVOKED },
        });
        // Local video access ends immediately; the SpotPlayer-side
        // revocation follows below (best effort, retried by admins).
        await tx.spotPlayerLicense.updateMany({
          where: {
            userId: payment.order.userId,
            courseId: { in: courseIds },
            status: SpotPlayerLicenseStatus.ACTIVE,
          },
          data: { status: SpotPlayerLicenseStatus.REVOKED, revokedAt: new Date() },
        });
      }
      if (revokeAccess) {
        await this.releaseOrderItems(tx, payment.order, { includeConfirmed: true });
      }
    });

    // Best-effort revocation on the SpotPlayer side; local access is
    // already revoked above, so a provider outage cannot block the refund.
    // revokeRemote acts on the already-REVOKED rows (revokeLicense would
    // short-circuit on them and never call SpotPlayer).
    for (const license of licenses) {
      await this.spotplayer.revokeRemote(license.id);
    }

    await this.audit.record('payment.refunded', {
      userId: actorId,
      entityType: 'payment',
      entityId: paymentId,
      metadata: {
        orderId: payment.orderId,
        amount,
        revokeAccess,
        partial: amount < payment.amount,
      },
    });
    try {
      await this.notifications.enqueueAndDispatch({
        templateKey: 'payment.refunded',
        userId: payment.order.userId,
        variables: { amount: faAmount(amount), orderNumber: payment.order.orderNumber },
        entityType: 'payment',
        entityId: paymentId,
      });
    } catch (error) {
      this.logger.warn(`Refund notification failed: ${String(error)}`);
    }

    return this.adminGetPayment(paymentId);
  }

  async adminGetPayment(id: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id },
      include: PAYMENT_ADMIN_INCLUDE,
    });
    if (!payment) throw new NotFoundException('پرداخت یافت نشد.');
    return this.serializeAdminPayment(payment);
  }

  async paymentReports() {
    const since = new Date(Date.now() - 29 * 86_400_000);
    since.setHours(0, 0, 0, 0);
    const [paidAgg, refundAgg, statusGroups, verifiedRecent, gatewayGroups, pendingOrders] =
      await Promise.all([
        this.prisma.payment.aggregate({
          where: { status: PaymentStatus.VERIFIED },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        this.prisma.refund.aggregate({
          where: { status: RefundStatus.COMPLETED },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        this.prisma.payment.groupBy({
          by: ['status'],
          _count: { _all: true },
        }),
        this.prisma.payment.findMany({
          where: {
            status: PaymentStatus.VERIFIED,
            verifiedAt: { gte: since },
          },
          select: { amount: true, verifiedAt: true },
        }),
        this.prisma.payment.groupBy({
          by: ['gateway'],
          where: { status: PaymentStatus.VERIFIED },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        this.prisma.order.count({ where: { status: OrderStatus.PENDING } }),
      ]);

    const byStatus: Record<string, number> = {};
    for (const group of statusGroups) {
      byStatus[group.status] = group._count._all;
    }

    const dailyMap = new Map<string, { amount: number; count: number }>();
    for (const payment of verifiedRecent) {
      const date = (payment.verifiedAt ?? new Date()).toISOString().slice(0, 10);
      const entry = dailyMap.get(date) ?? { amount: 0, count: 0 };
      entry.amount += payment.amount;
      entry.count += 1;
      dailyMap.set(date, entry);
    }
    const daily = [...dailyMap.entries()]
      .map(([date, value]) => ({ date, ...value }))
      .sort((a, b) => a.date.localeCompare(b.date));

    return {
      totals: {
        paidAmount: paidAgg._sum.amount ?? 0,
        paidCount: paidAgg._count._all,
        refundedAmount: refundAgg._sum.amount ?? 0,
        refundedCount: refundAgg._count._all,
        pendingOrders,
        failedPayments: byStatus.FAILED ?? 0,
        initiatedPayments: byStatus.INITIATED ?? 0,
      },
      byStatus,
      byGateway: gatewayGroups.map((group) => ({
        gateway: group.gateway,
        amount: group._sum.amount ?? 0,
        count: group._count._all,
      })),
      daily,
    };
  }

  /* ============================== helpers ============================== */

  /**
   * Cancels the seminar registrations / consultation bookings that an order
   * bought. With `includeConfirmed` a refund also revokes already-confirmed
   * seats; otherwise only unpaid (PENDING) seats are released, which frees
   * their capacity and lets other students book.
   */
  private async releaseOrderItems(
    tx: Prisma.TransactionClient,
    order: { id: string; userId: string; items: Array<{ seminarRegistrationId: string | null; consultationBookingId: string | null }> },
    options: { includeConfirmed: boolean },
  ): Promise<void> {
    const statuses = options.includeConfirmed
      ? [SeminarRegistrationStatus.PENDING, SeminarRegistrationStatus.CONFIRMED]
      : [SeminarRegistrationStatus.PENDING];
    const bookingStatuses = options.includeConfirmed
      ? [ConsultationBookingStatus.PENDING, ConsultationBookingStatus.CONFIRMED]
      : [ConsultationBookingStatus.PENDING];
    const now = new Date();
    for (const item of order.items) {
      if (item.seminarRegistrationId) {
        await tx.seminarRegistration.updateMany({
          where: {
            id: item.seminarRegistrationId,
            userId: order.userId,
            status: { in: statuses },
          },
          data: { status: SeminarRegistrationStatus.CANCELED, canceledAt: now },
        });
      }
      if (item.consultationBookingId) {
        await tx.consultationBooking.updateMany({
          where: {
            id: item.consultationBookingId,
            userId: order.userId,
            status: { in: bookingStatuses },
          },
          data: { status: ConsultationBookingStatus.CANCELED, canceledAt: now },
        });
      }
    }
  }

  /** Validates a discount code against an amount without claiming usage. */
  private async validateDiscount(rawCode: string, amount: number) {
    const code = rawCode.trim().toUpperCase();
    const row = await this.prisma.discountCode.findUnique({ where: { code } });
    if (!row || !row.isActive) {
      throw new BadRequestException('کد تخفیف معتبر نیست.');
    }
    if (row.expiresAt && row.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('این کد تخفیف منقضی شده است.');
    }
    if (row.maxUses > 0 && row.usedCount >= row.maxUses) {
      throw new BadRequestException('ظرفیت استفاده از این کد تخفیف تکمیل شده است.');
    }
    if (amount < row.minAmount) {
      throw new BadRequestException(
        `این کد تخفیف برای سفارش‌های از ${faAmount(row.minAmount)} تومان معتبر است.`,
      );
    }
    const discount =
      row.type === DiscountType.PERCENT
        ? Math.floor((amount * row.value) / 100)
        : row.value;
    return { row, amount: Math.min(Math.max(discount, 0), amount) };
  }

  /**
   * Atomically claims one use of a discount code inside the order
   * transaction. A concurrent order that exhausted `maxUses` in the
   * meantime sees zero updated rows and loses its claim.
   */
  private async claimDiscount(
    tx: Prisma.TransactionClient,
    row: { id: string; maxUses: number; expiresAt: Date | null },
  ): Promise<void> {
    const expiresOk = row.expiresAt
      ? { expiresAt: { gte: new Date() } }
      : {};
    const claimed = await tx.discountCode.updateMany({
      where: {
        id: row.id,
        isActive: true,
        ...expiresOk,
        OR: [{ maxUses: 0 }, { usedCount: { lt: row.maxUses } }],
      },
      data: { usedCount: { increment: 1 } },
    });
    if (claimed.count !== 1) {
      throw new ConflictException(
        'ظرفیت استفاده از این کد تخفیف همین حالا تکمیل شد؛ بدون کد ادامه بده.',
      );
    }
  }

  /** Returns a claimed use when an order is canceled or expires unpaid. */
  private async releaseDiscount(tx: Prisma.TransactionClient, discountCodeId: string) {
    await tx.discountCode.update({
      where: { id: discountCodeId },
      data: { usedCount: { decrement: 1 } },
    }).catch(() => undefined);
  }

  /** Fire-and-forget notification; delivery never blocks the order flow. */
  private async safeNotify(
    templateKey: string,
    userId: string,
    variables: Record<string, string>,
    entityType: string,
    entityId: string,
  ): Promise<void> {
    try {
      await this.notifications.enqueueAndDispatch({
        templateKey,
        userId,
        variables,
        entityType,
        entityId,
      });
    } catch (error) {
      this.logger.warn(`Notification ${templateKey} failed: ${String(error)}`);
    }
  }

  private async failPayment(
    payment: { id: string; orderId: string },
    userId: string,
    code: string,
    message: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const fresh = await tx.payment.findUnique({ where: { id: payment.id } });
      if (!fresh || fresh.status !== PaymentStatus.INITIATED) return;
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.FAILED,
          errorCode: code.slice(0, 100),
          errorMessage: message.slice(0, 500),
        },
      });
      const verifiedCount = await tx.payment.count({
        where: { orderId: payment.orderId, status: PaymentStatus.VERIFIED },
      });
      if (verifiedCount === 0) {
        await tx.order.update({
          where: { id: payment.orderId },
          data: { status: OrderStatus.FAILED },
        });
      }
    });
    await this.audit.record('payment.failed', {
      userId,
      entityType: 'payment',
      entityId: payment.id,
      metadata: { orderId: payment.orderId, code },
    });
    try {
      const order = await this.prisma.order.findUnique({
        where: { id: payment.orderId },
        select: { orderNumber: true },
      });
      await this.notifications.enqueueAndDispatch({
        templateKey: 'payment.failed',
        userId,
        variables: { orderNumber: order?.orderNumber ?? '' },
        entityType: 'payment',
        entityId: payment.id,
      });
    } catch (error) {
      this.logger.warn(`Failed-payment notification failed: ${String(error)}`);
    }
  }

  private async safeEnsureLicense(userId: string, courseId: string): Promise<void> {
    try {
      await this.spotplayer.ensureLicenseForEnrollment(userId, courseId);
    } catch (error) {
      this.logger.warn(
        `SpotPlayer license pre-issuance failed for user=${userId} course=${courseId}: ${String(error)}`,
      );
    }
  }

  private async generateOrderNumber(): Promise<string> {
    const now = new Date();
    const datePart = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const suffix = randomBytes(3).toString('hex').toUpperCase();
      const orderNumber = `RD-${datePart}-${suffix}`;
      const exists = await this.prisma.order.findUnique({
        where: { orderNumber },
        select: { id: true },
      });
      if (!exists) return orderNumber;
    }
    throw new Error('Could not generate a unique order number');
  }

  private normalizeIdempotencyKey(value?: string): string | null {
    if (!value) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (trimmed.length > 120) {
      throw new BadRequestException('کلید یکتا بیش از حد طولانی است.');
    }
    return trimmed;
  }

  private buildInvoiceSnapshot(input: {
    orderNumber: string;
    user: {
      firstName: string | null;
      lastName: string | null;
      phone: string | null;
      email: string | null;
    } | null;
    items: InvoiceItemSnapshot[];
    subtotal: number;
    discount: number;
    total: number;
    payment: { gateway: string; refId: string | null; verifiedAt: string } | null;
  }) {
    const name = [input.user?.firstName, input.user?.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();
    return {
      orderNumber: input.orderNumber,
      issuedAt: new Date().toISOString(),
      buyer: {
        name: name || null,
        phone: input.user?.phone ?? null,
        email: input.user?.email ?? null,
      },
      items: input.items,
      subtotal: input.subtotal,
      discount: input.discount,
      total: input.total,
      currency: 'IRT',
      payment: input.payment,
    };
  }

  private safeCallbackPayload(query: Record<string, unknown>): Prisma.InputJsonValue {
    const payload: Record<string, string> = {};
    for (const [key, value] of Object.entries(query)) {
      if (typeof value === 'string') payload[key] = value.slice(0, 200);
      else if (typeof value === 'number' || typeof value === 'boolean') {
        payload[key] = String(value);
      }
    }
    return payload;
  }

  private buildResultUrl(params: Record<string, string | undefined>): string {
    const base = this.config.get('PAYMENT_RESULT_URL', { infer: true });
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') search.set(key, value);
    }
    const qs = search.toString();
    const hashIndex = base.indexOf('#');
    if (hashIndex >= 0) {
      const before = base.slice(0, hashIndex);
      const hash = base.slice(hashIndex + 1);
      const separator = hash.includes('?') ? '&' : '?';
      return `${before}#${hash}${separator}${qs}`;
    }
    const separator = base.includes('?') ? '&' : '?';
    return `${base}${separator}${qs}`;
  }

  private isOrderStatus(value: string): value is OrderStatus {
    return Object.values(OrderStatus).includes(value as OrderStatus);
  }

  /**
   * Payments are live only when the master switch is on AND a real gateway
   * client is configured. A disabled/missing gateway always answers 503.
   */
  private isPaymentEnabled(): boolean {
    return (
      this.config.get('PAYMENT_ENABLED', { infer: true }) &&
      this.gateway.name !== 'none'
    );
  }

  private isPaymentStatus(value: string): value is PaymentStatus {
    return Object.values(PaymentStatus).includes(value as PaymentStatus);
  }

  private serializeOrder(order: OrderWithRelations) {
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      userId: order.userId,
      status: order.status,
      subtotal: order.subtotal,
      discount: order.discount,
      total: order.total,
      currency: order.currency,
      paymentMethod: order.paymentMethod,
      discountCode: order.discountCodeCode,
      paidAt: order.paidAt,
      expiresAt: order.expiresAt,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      items: order.items.map((item) => ({
        id: item.id,
        courseId: item.courseId,
        seminarRegistrationId: item.seminarRegistrationId,
        consultationBookingId: item.consultationBookingId,
        kind: item.courseId
          ? 'COURSE'
          : item.seminarRegistrationId
            ? 'SEMINAR'
            : item.consultationBookingId
              ? 'CONSULTATION'
              : 'OTHER',
        title: item.title,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
      })),
      payments: order.payments.map((payment) => this.serializePayment(payment)),
      invoice: order.invoice
        ? {
            id: order.invoice.id,
            invoiceNumber: order.invoice.invoiceNumber,
            issuedAt: order.invoice.issuedAt,
          }
        : null,
    };
  }

  private serializeAdminOrder(order: OrderAdminRow) {
    return {
      ...this.serializeOrder(order),
      user: order.user,
    };
  }

  private serializePayment(payment: PaymentRow) {
    return {
      id: payment.id,
      orderId: payment.orderId,
      gateway: payment.gateway,
      authority: payment.authority,
      redirectUrl: payment.redirectUrl,
      refId: payment.refId,
      amount: payment.amount,
      status: payment.status,
      errorCode: payment.errorCode,
      errorMessage: payment.errorMessage,
      verifiedAt: payment.verifiedAt,
      createdAt: payment.createdAt,
      updatedAt: payment.updatedAt,
    };
  }

  private serializeAdminPayment(payment: PaymentAdminRow) {
    return {
      ...this.serializePayment(payment),
      order: payment.order,
      refunds: payment.refunds.map((refund) => ({
        id: refund.id,
        amount: refund.amount,
        reason: refund.reason,
        status: refund.status,
        requestedById: refund.requestedById,
        createdAt: refund.createdAt,
      })),
    };
  }
}
