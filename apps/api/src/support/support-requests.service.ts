import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { AdminSettingsService } from '../admin/admin-settings.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import { paginate, pageOptions } from '../common/pagination.js';
import { faDigits, formatJalaliDate } from '../common/jalali.js';
import { SupportRequestKind, SupportRequestStatus } from '../generated/prisma/enums.js';
import type { AuthenticatedRequest } from '../common/security/roles.guard.js';
import type { Prisma } from '../generated/prisma/client.js';
import type {
  CreateConsultationRequestDto,
  CreateContactMessageDto,
  CreateTicketDto,
} from './dto/support-requests.dto.js';

/** A student may keep at most this many open counselling requests. */
const MAX_OPEN_CONSULTATIONS = 3;

const FORMAT_FA: Record<CreateConsultationRequestDto['format'], string> = {
  online: 'آنلاین',
  inperson: 'حضوری',
};

export interface ConsultationDetails {
  counselorId: string;
  counselorName: string;
  fieldId: string;
  grade: string;
  date: string;
  time: string;
  format: 'online' | 'inperson';
  quotedPrice?: number;
}

/**
 * Public «تماس با ما» + seminar interest + counselling booking requests, and
 * the admin triage of all of them. Everything is stored first (so nothing is
 * lost if e-mail is down) and then forwarded to the support mailbox / the
 * student's phone through the notification outbox.
 */
@Injectable()
export class SupportRequestsService {
  private readonly logger = new Logger(SupportRequestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: AdminSettingsService,
    private readonly notifications: NotificationService,
  ) {}

  /* ------------------------------ public form ------------------------------ */

  async create(dto: CreateContactMessageDto, request: AuthenticatedRequest) {
    if (dto.company && dto.company.trim() !== '') {
      // Bots fill the hidden field; answer like a success without storing.
      return { ok: true as const };
    }
    const seminarTitle = dto.seminarTitle?.trim() || undefined;
    const details: Prisma.InputJsonValue | undefined = seminarTitle ? { seminarTitle } : undefined;
    const message = await this.prisma.supportRequest.create({
      data: {
        kind: seminarTitle ? SupportRequestKind.SEMINAR : SupportRequestKind.GENERAL,
        name: dto.name.trim(),
        email: dto.email?.trim().toLowerCase() || null,
        phone: dto.phone?.trim() || null,
        subject: dto.subject.trim(),
        body: dto.body.trim(),
        details,
        ipAddress: request.ip?.slice(0, 64) ?? null,
        userAgent: request.headers?.['user-agent']?.slice(0, 300) ?? null,
      },
    });
    await this.audit.record('contact.created', {
      entityType: 'support_request',
      entityId: message.id,
      request,
    });
    await this.forwardToStaff(message.id);
    return { ok: true as const, id: message.id };
  }

  /* ---------------------------- counselling (student) ---------------------------- */

  async createConsultation(
    dto: CreateConsultationRequestDto,
    actor: { id: string },
    request: AuthenticatedRequest,
  ) {
    const open = await this.prisma.supportRequest.count({
      where: {
        userId: actor.id,
        kind: SupportRequestKind.CONSULTATION,
        status: { in: [SupportRequestStatus.NEW, SupportRequestStatus.READ] },
      },
    });
    if (open >= MAX_OPEN_CONSULTATIONS) {
      throw new BadRequestException(
        `شما ${faDigits(MAX_OPEN_CONSULTATIONS)} درخواست مشاورهٔ باز دارید؛ تا پاسخ‌گویی، درخواست تازه ثبت نمی‌شود.`,
      );
    }
    const student = await this.prisma.user.findUnique({
      where: { id: actor.id },
      select: { firstName: true, lastName: true, phone: true, email: true },
    });
    const studentName = student ? [student.firstName, student.lastName].filter(Boolean).join(' ') : '';
    const date = new Date(`${dto.date}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.getTime() < Date.now() - 86_400_000) {
      throw new BadRequestException('زمان پیشنهادی باید امروز یا بعد از امروز باشد.');
    }
    const details: ConsultationDetails = {
      counselorId: dto.counselorId,
      counselorName: dto.counselorName.trim(),
      fieldId: dto.fieldId,
      grade: dto.grade.trim(),
      date: dto.date,
      time: dto.time,
      format: dto.format,
      ...(dto.quotedPrice !== undefined ? { quotedPrice: dto.quotedPrice } : {}),
    };
    const subject = `درخواست مشاوره با ${details.counselorName} — پایهٔ ${details.grade}`;
    const row = await this.prisma.supportRequest.create({
      data: {
        kind: SupportRequestKind.CONSULTATION,
        status: SupportRequestStatus.NEW,
        name: studentName || 'دانش‌آموز',
        email: student?.email ?? null,
        phone: student?.phone ?? null,
        userId: actor.id,
        subject,
        body: dto.note?.trim() || 'بدون توضیح اضافه.',
        details: details as unknown as Prisma.InputJsonValue,
        ipAddress: request.ip?.slice(0, 64) ?? null,
        userAgent: request.headers?.['user-agent']?.slice(0, 300) ?? null,
      },
    });
    await this.audit.record('consultation.requested', {
      userId: actor.id,
      entityType: 'support_request',
      entityId: row.id,
      request,
    });
    await this.forwardToStaff(row.id);
    // Acknowledge by SMS (no sensitive content — the answer is read in the dashboard).
    if (student?.phone) {
      await this.safeEnqueue({
        templateKey: 'consultation.received',
        userId: actor.id,
        phone: student.phone,
        variables: { counselor: details.counselorName },
        entityType: 'support_request',
        entityId: row.id,
      });
    }
    return { ok: true as const, id: row.id };
  }

  async mine(userId: string) {
    const rows = await this.prisma.supportRequest.findMany({
      where: { userId, kind: SupportRequestKind.CONSULTATION },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        status: r.status,
        subject: r.subject,
        reply: r.reply,
        details: (r.details as ConsultationDetails | null) ?? null,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),
    };
  }

  /* ---------------------------- tickets (Phase 14) ---------------------------- */

  /** A signed-in student opens a general support ticket from the dashboard. */
  async createTicket(
    dto: CreateTicketDto,
    actor: { id: string },
    request: AuthenticatedRequest,
  ) {
    const open = await this.prisma.supportRequest.count({
      where: {
        userId: actor.id,
        kind: SupportRequestKind.GENERAL,
        status: { in: [SupportRequestStatus.NEW, SupportRequestStatus.READ] },
      },
    });
    if (open >= MAX_OPEN_CONSULTATIONS) {
      throw new BadRequestException(
        `شما ${faDigits(MAX_OPEN_CONSULTATIONS)} پیام باز دارید؛ تا پاسخ‌گویی، پیام تازه ثبت نمی‌شود.`,
      );
    }
    const student = await this.prisma.user.findUnique({
      where: { id: actor.id },
      select: { firstName: true, lastName: true, phone: true, email: true },
    });
    const studentName = student ? [student.firstName, student.lastName].filter(Boolean).join(' ') : '';
    const row = await this.prisma.supportRequest.create({
      data: {
        kind: SupportRequestKind.GENERAL,
        status: SupportRequestStatus.NEW,
        name: studentName || 'دانش‌آموز',
        email: student?.email ?? null,
        phone: student?.phone ?? null,
        userId: actor.id,
        subject: dto.subject,
        body: dto.body,
        ipAddress: request.ip?.slice(0, 64) ?? null,
        userAgent: request.headers?.['user-agent']?.slice(0, 300) ?? null,
      },
    });
    await this.audit.record('ticket.created', {
      userId: actor.id,
      entityType: 'support_request',
      entityId: row.id,
      request,
    });
    await this.forwardToStaff(row.id);
    return { ok: true as const, id: row.id };
  }

  /** Every support request of the signed-in student, newest first. */
  async tickets(userId: string) {
    const rows = await this.prisma.supportRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        status: r.status,
        subject: r.subject,
        body: r.body,
        reply: r.reply,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),
    };
  }

  /* --------------------------------- admin --------------------------------- */

  async list(query: {
    status?: SupportRequestStatus;
    kind?: SupportRequestKind;
    page?: number;
    limit?: number;
  }) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.SupportRequestWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.kind ? { kind: query.kind } : {}),
    };
    const [total, items, newCount] = await Promise.all([
      this.prisma.supportRequest.count({ where }),
      this.prisma.supportRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
      }),
      this.prisma.supportRequest.count({ where: { status: SupportRequestStatus.NEW } }),
    ]);
    return { ...paginate(items, total, options), newCount };
  }

  async newCount() {
    return this.prisma.supportRequest.count({ where: { status: SupportRequestStatus.NEW } });
  }

  async setStatus(
    id: string,
    status: SupportRequestStatus,
    actorId: string,
    reply?: string,
  ) {
    const existing = await this.prisma.supportRequest.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('درخواست پیدا نشد.');
    const replyText = reply?.trim();
    if (status === SupportRequestStatus.ANSWERED && !existing.reply && !replyText) {
      throw new BadRequestException('برای وضعیت «پاسخ داده شد» متن پاسخ را بنویسید.');
    }
    const updated = await this.prisma.supportRequest.update({
      where: { id },
      data: {
        status,
        ...(replyText !== undefined ? { reply: replyText || null } : {}),
        readAt: status === SupportRequestStatus.NEW ? null : existing.readAt ?? new Date(),
      },
    });
    await this.audit.record('support.status_changed', {
      userId: actorId,
      entityType: 'support_request',
      entityId: id,
      metadata: { status, hasReply: !!updated.reply },
    });
    if (
      status === SupportRequestStatus.ANSWERED &&
      existing.status !== SupportRequestStatus.ANSWERED &&
      existing.userId
    ) {
      const student = await this.prisma.user.findUnique({
        where: { id: existing.userId },
        select: { phone: true },
      });
      if (student?.phone) {
        await this.safeEnqueue({
          templateKey: 'consultation.answered',
          userId: existing.userId,
          phone: student.phone,
          entityType: 'support_request',
          entityId: id,
        });
      }
    }
    return updated;
  }

  /* -------------------------------- helpers -------------------------------- */

  /** E-mails the support mailbox (if configured) — failures never block the visitor. */
  private async forwardToStaff(id: string) {
    const supportEmail = await this.settings.get<string>('site.supportEmail');
    if (!supportEmail) return;
    const row = await this.prisma.supportRequest.findUnique({ where: { id } });
    if (!row) return;
    const contact = row.email ?? row.phone ?? '—';
    const details = row.details as (Partial<ConsultationDetails> & { seminarTitle?: string }) | null;
    const common = {
      email: supportEmail,
      entityType: 'support_request',
      entityId: row.id,
    };
    try {
      if (row.kind === SupportRequestKind.CONSULTATION && details) {
        const requestedAt = new Date(row.createdAt);
        await this.notifications.enqueueAndDispatch({
          ...common,
          templateKey: 'consultation.requested',
          variables: {
            name: row.name,
            contact,
            counselor: details.counselorName ?? '—',
            grade: details.grade ?? '—',
            date: formatJalaliDate(new Date(`${details.date}T00:00:00Z`)),
            time: details.time ?? '—',
            format: FORMAT_FA[details.format ?? 'online'],
            note: row.body,
            createdAt: `${formatJalaliDate(requestedAt)} ${requestedAt.toTimeString().slice(0, 5)}`,
          },
        });
      } else if (row.kind === SupportRequestKind.SEMINAR) {
        await this.notifications.enqueueAndDispatch({
          ...common,
          templateKey: 'seminar.request',
          variables: {
            seminar: details?.seminarTitle ?? row.subject,
            name: row.name,
            contact,
            body: row.body,
            time: this.notifications.now(),
          },
        });
      } else {
        await this.notifications.enqueueAndDispatch({
          ...common,
          templateKey: 'contact.message',
          variables: {
            name: row.name,
            contact,
            subject: row.subject,
            body: row.body,
            time: this.notifications.now(),
          },
        });
      }
    } catch (error) {
      this.logger.warn(`Support request ${id} e-mail forwarding failed: ${String(error)}`);
    }
  }

  private async safeEnqueue(input: Parameters<NotificationService['enqueueAndDispatch']>[0]) {
    try {
      await this.notifications.enqueueAndDispatch(input);
    } catch (error) {
      this.logger.warn(`Notification ${input.templateKey} could not be enqueued: ${String(error)}`);
    }
  }
}
