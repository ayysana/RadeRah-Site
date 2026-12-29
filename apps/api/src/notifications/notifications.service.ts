import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { paginate, pageOptions } from '../common/pagination.js';
import { normalizeIranianMobile } from '../common/phone.js';
import {
  NotificationChannel,
  NotificationStatus,
} from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import {
  DEFAULT_NOTIFICATION_TEMPLATES,
  renderTemplate,
  sanitizeTemplateVars,
} from './templates.js';
import {
  displayName,
  formatPersianDate,
  formatToman,
  maskRecipient,
  sanitizeProviderError,
} from './notification.utils.js';
import {
  SMS_PROVIDER_CLIENT,
  type SmsProvider,
} from './providers/sms.provider.js';
import {
  EMAIL_PROVIDER_CLIENT,
  type EmailProvider,
} from './providers/email.provider.js';
import type {
  QueryNotificationsDto,
  TestNotificationDto,
  UpdateNotificationTemplateDto,
} from './dto/notification.dto.js';

type NotificationRow = Prisma.NotificationGetPayload<Record<string, never>>;
type NotificationWithUser = Prisma.NotificationGetPayload<{
  include: {
    user: {
      select: {
        id: true;
        firstName: true;
        lastName: true;
        phone: true;
        email: true;
      };
    };
  };
}>;

export interface SendNotificationInput {
  templateKey: string;
  userId?: string | null;
  phone?: string | null;
  email?: string | null;
  vars?: Record<string, unknown>;
  /** Overrides the template channel (used by the admin test endpoint). */
  channel?: NotificationChannel;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_RETRY_DELAY_MS = 3_600_000;

/**
 * Outbound notification delivery (SMS + email).
 *
 * - Templates live in the database (seeded from Persian defaults at boot)
 *   and can be edited from the admin dashboard.
 * - Every delivery is recorded with status, attempt count, sanitized error
 *   and provider message id. OTP codes never pass through this service.
 * - `send()` is best-effort and never throws to callers: business actions
 *   (enrollment, payment) must not fail because an SMS gateway is down.
 * - Failed deliveries are retried automatically in the background
 *   (exponential backoff) up to `NOTIFICATION_MAX_ATTEMPTS`; administrators
 *   can also retry or resend manually.
 */
@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly timers = new Set<NodeJS.Timeout>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly audit: AuditService,
    @Inject(SMS_PROVIDER_CLIENT) private readonly sms: SmsProvider,
    @Inject(EMAIL_PROVIDER_CLIENT) private readonly email: EmailProvider,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.seedTemplates();
    } catch (error) {
      // Never block application startup on seeding: the readiness probe
      // reports a database outage, and templates can be seeded on the next
      // successful boot (or manually via the admin panel).
      this.logger.warn(
        `Notification templates could not be seeded at boot: ${sanitizeProviderError(error)}`,
      );
    }
  }

  onModuleDestroy(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }

  /** Seeds missing default templates without overwriting admin edits. */
  async seedTemplates(): Promise<void> {
    for (const seed of DEFAULT_NOTIFICATION_TEMPLATES) {
      const existing = await this.prisma.notificationTemplate.findUnique({
        where: { key: seed.key },
        select: { id: true },
      });
      if (existing) continue;
      try {
        await this.prisma.notificationTemplate.create({
          data: {
            key: seed.key,
            channel: seed.channel,
            subject: seed.subject,
            body: seed.body,
            description: seed.description,
            isActive: true,
          },
        });
      } catch {
        // Another instance may have seeded the same key concurrently.
      }
    }
  }

  /* ============================== sending ============================== */

  /**
   * Renders a template, records a Notification row and attempts delivery.
   * Returns the notification row, or null when the template is missing /
   * inactive or the recipient has no address for the channel. Never throws.
   */
  async send(input: SendNotificationInput): Promise<NotificationRow | null> {
    try {
      const template = await this.prisma.notificationTemplate.findUnique({
        where: { key: input.templateKey },
      });
      if (!template || !template.isActive) {
        this.logger.debug(
          `Notification skipped: template "${input.templateKey}" missing or inactive`,
        );
        return null;
      }

      const user = input.userId
        ? await this.prisma.user.findUnique({
            where: { id: input.userId },
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phone: true,
              email: true,
            },
          })
        : null;

      const channel = input.channel ?? template.channel;
      const recipient =
        channel === NotificationChannel.SMS
          ? (input.phone ?? user?.phone ?? null)
          : (input.email ?? user?.email ?? null);
      if (!recipient) return null;

      const vars: Record<string, string> = {
        ...(user ? { name: displayName(user) } : {}),
        ...sanitizeTemplateVars(input.vars),
      };
      const subject = template.subject
        ? renderTemplate(template.subject, vars)
        : null;
      const body = renderTemplate(template.body, vars);

      const created = await this.prisma.notification.create({
        data: {
          userId: user?.id ?? null,
          channel,
          templateKey: template.key,
          recipient,
          subject,
          body,
          payload: vars as Prisma.InputJsonValue,
          status: NotificationStatus.QUEUED,
          maxAttempts: this.maxAttempts,
        },
      });
      return await this.deliver(created.id);
    } catch (error) {
      this.logger.error(
        `Failed to enqueue notification "${input.templateKey}": ${sanitizeProviderError(error)}`,
      );
      return null;
    }
  }

  /* --------------------------- typed event helpers --------------------------- */

  async enrollmentConfirmed(userId: string, courseTitle: string): Promise<void> {
    await this.send({
      templateKey: 'enrollment_confirmed',
      userId,
      vars: { course: courseTitle },
    });
  }

  async courseAccessGranted(userId: string, courseTitle: string): Promise<void> {
    await this.send({
      templateKey: 'course_access_granted',
      userId,
      vars: { course: courseTitle },
    });
  }

  async paymentSucceeded(input: {
    userId: string;
    amount: number;
    orderNumber: string;
    refId?: string | null;
  }): Promise<void> {
    const vars = {
      amount: formatToman(input.amount),
      orderNumber: input.orderNumber,
      refId: input.refId ?? '—',
    };
    await this.send({ templateKey: 'payment_success', userId: input.userId, vars });
    await this.send({ templateKey: 'payment_receipt', userId: input.userId, vars });
  }

  async paymentFailed(userId: string, orderNumber: string): Promise<void> {
    await this.send({
      templateKey: 'payment_failed',
      userId,
      vars: { orderNumber },
    });
  }

  async licenseExpired(input: {
    userId: string;
    courseTitle: string;
    expiresAt: Date | null;
  }): Promise<void> {
    await this.send({
      templateKey: 'license_expiring',
      userId: input.userId,
      vars: {
        course: input.courseTitle,
        expiresAt: input.expiresAt ? formatPersianDate(input.expiresAt) : '—',
      },
    });
  }

  /**
   * Security notice: SMS when the user has a phone, otherwise email. The
   * message text is supplied by the calling service and never includes
   * secrets (passwords, OTPs, tokens).
   */
  async securityAlert(userId: string, message: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { phone: true, email: true },
    });
    if (!user) return;
    if (user.phone) {
      await this.send({
        templateKey: 'security_alert',
        userId,
        vars: { message },
      });
    } else if (user.email) {
      await this.send({
        templateKey: 'security_alert_email',
        userId,
        vars: { message },
      });
    }
  }

  async welcomeStaff(userId: string, email: string): Promise<void> {
    await this.send({ templateKey: 'welcome', userId, email });
  }

  /* ============================== delivery ============================== */

  private async deliver(notificationId: string): Promise<NotificationRow | null> {
    const row = await this.prisma.notification.findUnique({
      where: { id: notificationId },
    });
    if (!row) return null;
    if (row.status === NotificationStatus.SENT) return row;

    const attempts = row.attempts + 1;
    try {
      const result = await this.dispatch(row);
      return await this.prisma.notification.update({
        where: { id: row.id },
        data: {
          status: NotificationStatus.SENT,
          attempts,
          sentAt: new Date(),
          providerMessageId: result.providerMessageId ?? null,
          lastError: null,
          scheduledAt: null,
        },
      });
    } catch (error) {
      const lastError = sanitizeProviderError(error);
      const failed = attempts >= row.maxAttempts;
      const updated = await this.prisma.notification.update({
        where: { id: row.id },
        data: {
          status: failed ? NotificationStatus.FAILED : NotificationStatus.RETRYING,
          attempts,
          lastError,
          scheduledAt: failed
            ? null
            : new Date(Date.now() + this.retryDelayMs(attempts)),
        },
      });
      this.logger.warn(
        `Notification ${row.id} (${row.templateKey}) delivery failed ` +
          `(attempt ${attempts}/${row.maxAttempts}): ${lastError}`,
      );
      if (!failed && this.autoRetry) this.scheduleRetry(row.id, attempts);
      return updated;
    }
  }

  private async dispatch(
    row: NotificationRow,
  ): Promise<{ providerMessageId?: string }> {
    if (row.channel === NotificationChannel.SMS) {
      return this.sms.send({ phone: row.recipient, message: row.body });
    }
    return this.email.send({
      to: row.recipient,
      subject: row.subject ?? 'اعلان رَدِ راه',
      text: row.body,
    });
  }

  private scheduleRetry(notificationId: string, attempts: number): void {
    const delay = this.retryDelayMs(attempts);
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      void this.autoRetryOnce(notificationId);
    }, delay);
    timer.unref?.();
    this.timers.add(timer);
  }

  private async autoRetryOnce(notificationId: string): Promise<void> {
    try {
      const row = await this.prisma.notification.findUnique({
        where: { id: notificationId },
      });
      if (!row || row.status !== NotificationStatus.RETRYING) return;
      await this.deliver(notificationId);
    } catch (error) {
      this.logger.warn(
        `Auto-retry failed for notification ${notificationId}: ${sanitizeProviderError(error)}`,
      );
    }
  }

  private retryDelayMs(attempts: number): number {
    const base = this.config.get('NOTIFICATION_RETRY_DELAY_MS', { infer: true });
    return Math.min(base * 2 ** Math.max(attempts - 1, 0), MAX_RETRY_DELAY_MS);
  }

  private get maxAttempts(): number {
    return this.config.get('NOTIFICATION_MAX_ATTEMPTS', { infer: true });
  }

  private get autoRetry(): boolean {
    return this.config.get('NOTIFICATION_AUTO_RETRY', { infer: true });
  }

  /* ============================== admin ============================== */

  status() {
    return {
      sms: {
        provider: this.sms.name,
        configured: this.sms.configured,
      },
      email: {
        provider: this.email.name,
        configured: this.email.configured,
      },
      otpDelivery: this.config.get('OTP_DELIVERY', { infer: true }),
      maxAttempts: this.maxAttempts,
      autoRetry: this.autoRetry,
      retryDelayMs: this.config.get('NOTIFICATION_RETRY_DELAY_MS', { infer: true }),
    };
  }

  async listTemplates() {
    const templates = await this.prisma.notificationTemplate.findMany({
      orderBy: { key: 'asc' },
    });
    return templates.map((template) => ({
      id: template.id,
      key: template.key,
      channel: template.channel,
      subject: template.subject,
      body: template.body,
      description: template.description,
      isActive: template.isActive,
      updatedAt: template.updatedAt,
    }));
  }

  async updateTemplate(
    key: string,
    dto: UpdateNotificationTemplateDto,
    actorId: string,
  ) {
    const template = await this.prisma.notificationTemplate.findUnique({
      where: { key },
    });
    if (!template) throw new NotFoundException('قالب اعلان یافت نشد.');

    const updated = await this.prisma.notificationTemplate.update({
      where: { key },
      data: {
        ...(dto.subject !== undefined
          ? { subject: dto.subject.trim() ? dto.subject.trim() : null }
          : {}),
        ...(dto.body !== undefined ? { body: dto.body.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description.trim() || null }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
    await this.audit.record('notification.template_updated', {
      userId: actorId,
      entityType: 'notification_template',
      entityId: updated.id,
      metadata: {
        key,
        fields: Object.keys(dto).filter((field) => dto[field as keyof UpdateNotificationTemplateDto] !== undefined),
      },
    });
    return {
      id: updated.id,
      key: updated.key,
      channel: updated.channel,
      subject: updated.subject,
      body: updated.body,
      description: updated.description,
      isActive: updated.isActive,
      updatedAt: updated.updatedAt,
    };
  }

  async listNotifications(query: QueryNotificationsDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.NotificationWhereInput = {};
    if (
      query.channel &&
      Object.values(NotificationChannel).includes(
        query.channel as NotificationChannel,
      )
    ) {
      where.channel = query.channel as NotificationChannel;
    }
    if (
      query.status &&
      Object.values(NotificationStatus).includes(
        query.status as NotificationStatus,
      )
    ) {
      where.status = query.status as NotificationStatus;
    }
    if (query.templateKey) where.templateKey = query.templateKey;
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { recipient: { contains: search } },
        { templateKey: { contains: search, mode: 'insensitive' } },
        { user: { phone: { contains: search } } },
        { user: { email: { contains: search, mode: 'insensitive' } } },
        { user: { firstName: { contains: search, mode: 'insensitive' } } },
        { user: { lastName: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phone: true,
              email: true,
            },
          },
        },
      }),
    ]);
    return paginate(
      items.map((item) => this.serializeNotification(item)),
      total,
      options,
    );
  }

  /** Re-attempts delivery of a failed/pending notification. */
  async retry(id: string, actorId: string) {
    const row = await this.prisma.notification.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('اعلان یافت نشد.');
    if (row.status === NotificationStatus.SENT) {
      throw new BadRequestException(
        'این اعلان قبلاً ارسال شده است؛ برای ارسال مجدد از «ارسال دوباره» استفاده کنید.',
      );
    }
    const updated = await this.deliver(row.id);
    await this.audit.record('notification.retried', {
      userId: actorId,
      entityType: 'notification',
      entityId: row.id,
      metadata: { templateKey: row.templateKey, status: updated?.status },
    });
    return this.serializeNotification(await this.requireWithUser(id));
  }

  /** Re-sends a notification (any status) to the same recipient. */
  async resend(id: string, actorId: string) {
    const row = await this.prisma.notification.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('اعلان یافت نشد.');
    await this.prisma.notification.update({
      where: { id },
      data: {
        attempts: 0,
        status: NotificationStatus.QUEUED,
        lastError: null,
        scheduledAt: null,
      },
    });
    const updated = await this.deliver(id);
    await this.audit.record('notification.resent', {
      userId: actorId,
      entityType: 'notification',
      entityId: row.id,
      metadata: { templateKey: row.templateKey, status: updated?.status },
    });
    return this.serializeNotification(await this.requireWithUser(id));
  }

  /** Sends a test message from the admin panel to verify provider setup. */
  async sendTest(dto: TestNotificationDto, actorId: string) {
    let recipient: string;
    if (dto.channel === NotificationChannel.SMS) {
      const normalized = normalizeIranianMobile(dto.recipient);
      if (!normalized) {
        throw new BadRequestException('شمارهٔ موبایل معتبر نیست.');
      }
      recipient = normalized;
    } else {
      const email = dto.recipient.trim().toLowerCase();
      if (!EMAIL_PATTERN.test(email)) {
        throw new BadRequestException('ایمیل معتبر نیست.');
      }
      recipient = email;
    }

    const vars = sanitizeTemplateVars(dto.vars);
    let created: NotificationRow;
    if (dto.templateKey) {
      const template = await this.prisma.notificationTemplate.findUnique({
        where: { key: dto.templateKey },
      });
      if (!template) throw new NotFoundException('قالب اعلان یافت نشد.');
      created = await this.prisma.notification.create({
        data: {
          channel: dto.channel,
          templateKey: template.key,
          recipient,
          subject: template.subject
            ? renderTemplate(template.subject, vars)
            : null,
          body: renderTemplate(template.body, vars),
          payload: vars as Prisma.InputJsonValue,
          status: NotificationStatus.QUEUED,
          maxAttempts: this.maxAttempts,
        },
      });
    } else {
      created = await this.prisma.notification.create({
        data: {
          channel: dto.channel,
          templateKey: 'test',
          recipient,
          subject:
            dto.channel === NotificationChannel.EMAIL
              ? 'پیام آزمایشی رَدِ راه'
              : null,
          body: 'این یک پیام آزمایشی از پنل مدیریت رَدِ راه است.',
          payload: {} as Prisma.InputJsonValue,
          status: NotificationStatus.QUEUED,
          maxAttempts: this.maxAttempts,
        },
      });
    }

    const delivered = await this.deliver(created.id);
    await this.audit.record('notification.test_sent', {
      userId: actorId,
      entityType: 'notification',
      entityId: created.id,
      metadata: {
        channel: dto.channel,
        templateKey: dto.templateKey ?? 'test',
        status: delivered?.status,
      },
    });
    return this.serializeNotification(await this.requireWithUser(created.id));
  }

  /* ============================== helpers ============================== */

  private async requireWithUser(id: string): Promise<NotificationWithUser> {
    const row = await this.prisma.notification.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            email: true,
          },
        },
      },
    });
    if (!row) throw new NotFoundException('اعلان یافت نشد.');
    return row;
  }

  private serializeNotification(row: NotificationWithUser) {
    return {
      id: row.id,
      userId: row.userId,
      channel: row.channel,
      templateKey: row.templateKey,
      recipient: maskRecipient(row.channel, row.recipient),
      subject: row.subject,
      body: row.body,
      status: row.status,
      attempts: row.attempts,
      maxAttempts: row.maxAttempts,
      lastError: row.lastError,
      providerMessageId: row.providerMessageId,
      scheduledAt: row.scheduledAt,
      sentAt: row.sentAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      user: row.user,
    };
  }
}
