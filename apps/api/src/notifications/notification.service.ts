import { BadRequestException, Inject, Injectable, Logger, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationChannel, NotificationStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { paginate, pageOptions } from '../common/pagination.js';
import { formatJalaliDateTime } from '../common/jalali.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { BUILTIN_TEMPLATES, TEMPLATE_KEYS } from './templates.js';
import { SMS_PROVIDER, SmsProviderError, type SmsProvider } from './providers/sms.provider.js';
import { EMAIL_PROVIDER, type EmailProvider } from './providers/email.provider.js';
import type { QueryNotificationsDto, UpdateTemplateDto } from './dto/notification.dto.js';

export interface EnqueueInput {
  templateKey: string;
  userId?: string | null;
  phone?: string | null;
  email?: string | null;
  variables?: Record<string, string | number | null | undefined>;
  entityType?: string;
  entityId?: string;
}

/** Exponential back-off between delivery attempts (milliseconds). */
const BACKOFF_MS = [60_000, 5 * 60_000, 15 * 60_000];

type Client = PrismaService | Prisma.TransactionClient;

/**
 * Notifications: transactional outbox + delivery.
 *
 * Business flows call `enqueue()` (optionally inside their own transaction)
 * which renders a Persian template and stores a PENDING row. The worker
 * then delivers due rows through the configured SMS / e-mail providers,
 * retrying with back-off and recording every attempt. One-time codes are
 * never persisted (template `storeBody = false`).
 */
@Injectable()
export class NotificationService implements OnApplicationBootstrap {
  private readonly logger = new Logger(NotificationService.name);
  private templates = new Map<string, { title: string | null; body: string; channel: NotificationChannel; storeBody: boolean; enabled: boolean }>();
  private ready: Promise<void> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.ensureTemplates();
    } catch (error) {
      // Seeding must never keep the API from booting (health, admin, …).
      // `ready` is reset so the next enqueue retries the seed.
      this.logger.error(`Notification template seeding failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Seeds built-in templates without touching administrator edits. */
  async ensureTemplates(): Promise<void> {
    this.ready ??= (async () => {
      await this.prisma.notificationTemplate.createMany({
        data: BUILTIN_TEMPLATES.map((t) => ({
          key: t.key,
          channel: t.channel,
          title: t.title,
          body: t.body,
          variables: t.variables,
          storeBody: t.storeBody,
          enabled: true,
          builtIn: true,
        })),
        skipDuplicates: true,
      });
      await this.reloadTemplates();
    })().catch((error: unknown) => {
      this.ready = null;
      throw error;
    });
    return this.ready;
  }

  /** Drops the in-memory template cache so the next use re-reads the database. */
  invalidateTemplates(): void {
    this.ready = null;
    this.templates.clear();
  }

  async reloadTemplates(): Promise<void> {
    const rows = await this.prisma.notificationTemplate.findMany();
    this.templates = new Map(rows.map((row) => [row.key, { title: row.title, body: row.body, channel: row.channel, storeBody: row.storeBody, enabled: row.enabled }]));
  }

  /* ------------------------------ rendering ------------------------------ */

  render(template: { body: string; title: string | null }, variables: Record<string, string | number | null | undefined> = {}): { subject: string | null; body: string } {
    const fill = (text: string) =>
      text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, name: string) => {
        const value = variables[name];
        return value === undefined || value === null ? '' : String(value);
      });
    return { subject: template.title ? fill(template.title) : null, body: fill(template.body) };
  }

  /* ------------------------------- enqueue ------------------------------- */

  /**
   * Creates a pending notification. Returns the row (or null when the
   * template is disabled/unknown). When no recipient is available the row
   * is still recorded as FAILED so operators can see the gap.
   */
  async enqueue(input: EnqueueInput, client: Client = this.prisma) {
    await this.ensureTemplates();
    const template = this.templates.get(input.templateKey);
    if (!template) {
      this.logger.warn(`Unknown notification template: ${input.templateKey}`);
      return null;
    }
    if (!template.enabled) return null;

    let phone = input.phone ?? null;
    let email = input.email ?? null;
    if (input.userId && (!phone || !email)) {
      const user = await client.user.findUnique({ where: { id: input.userId }, select: { phone: true, email: true } });
      phone ??= user?.phone ?? null;
      email ??= user?.email ?? null;
    }
    const recipient = template.channel === NotificationChannel.SMS ? phone : email;
    const rendered = this.render(template, input.variables);

    return client.notificationLog.create({
      data: {
        templateKey: input.templateKey,
        channel: template.channel,
        recipient: recipient ?? '',
        userId: input.userId ?? null,
        subject: rendered.subject,
        body: template.storeBody ? rendered.body : null,
        status: recipient ? NotificationStatus.PENDING : NotificationStatus.FAILED,
        maxAttempts: this.config.get('NOTIFICATION_MAX_ATTEMPTS', { infer: true }),
        nextAttemptAt: new Date(),
        lastError: recipient ? null : 'recipient_missing',
        entityType: input.entityType,
        entityId: input.entityId,
      },
    });
  }

  /* ------------------------------- delivery ------------------------------- */

  /** Delivers every due row (PENDING with nextAttemptAt <= now), oldest first. */
  async dispatchDue(limit = 50): Promise<{ processed: number; sent: number; failed: number }> {
    const due = await this.prisma.notificationLog.findMany({
      where: { status: NotificationStatus.PENDING, nextAttemptAt: { lte: new Date() } },
      orderBy: { nextAttemptAt: 'asc' },
      take: Math.min(Math.max(limit, 1), 200),
    });
    let sent = 0;
    let failed = 0;
    for (const row of due) {
      const result = await this.deliver(row);
      if (result === NotificationStatus.SENT) sent += 1;
      else if (result === NotificationStatus.FAILED) failed += 1;
    }
    return { processed: due.length, sent, failed };
  }

  /** Delivers one row immediately (also used right after enqueue). */
  async deliver(row: { id: string; channel: NotificationChannel; recipient: string; subject: string | null; body: string | null; templateKey: string; attempts: number; maxAttempts: number }): Promise<NotificationStatus> {
    const attempts = row.attempts + 1;
    try {
      if (!row.recipient) throw new SmsProviderError('No recipient', 'recipient_missing', false);
      if (!row.body) throw new SmsProviderError('Message body missing', 'body_missing', false);
      const result =
        row.channel === NotificationChannel.SMS
          ? await this.sms.send(row.recipient, row.body)
          : await this.email.send({
              to: row.recipient,
              subject: row.subject ?? 'رَدِ راه',
              text: row.body,
              html: row.body.replaceAll('\n', '<br />'),
            });
      return this.markSent(row.id, attempts, result.messageId);
    } catch (error) {
      const retryable = error instanceof SmsProviderError ? error.retryable : true;
      const message = error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500);
      const exhausted = !retryable || attempts >= row.maxAttempts;
      await this.prisma.notificationLog.update({
        where: { id: row.id },
        data: {
          attempts,
          status: exhausted ? NotificationStatus.FAILED : NotificationStatus.PENDING,
          lastError: `${error instanceof SmsProviderError ? error.code : 'error'}: ${message}`,
          nextAttemptAt: exhausted ? undefined : new Date(Date.now() + (BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)] ?? BACKOFF_MS[BACKOFF_MS.length - 1])),
        },
      });
      this.logger.warn(`Notification ${row.id} (${row.templateKey}) attempt ${attempts}/${row.maxAttempts} failed: ${message}`);
      return exhausted ? NotificationStatus.FAILED : NotificationStatus.PENDING;
    }
  }

  private async markSent(id: string, attempts: number, providerId: string): Promise<NotificationStatus> {
    await this.prisma.notificationLog.update({
      where: { id: id },
      data: { status: NotificationStatus.SENT, attempts, providerId, sentAt: new Date(), lastError: null },
    });
    return NotificationStatus.SENT;
  }

  /** Enqueue and try to deliver right away (low-latency path). */
  async enqueueAndDispatch(input: EnqueueInput, client: Client = this.prisma) {
    const row = await this.enqueue(input, client);
    if (row && row.status === NotificationStatus.PENDING) await this.deliver(row);
    return row;
  }

  /**
   * Sends a message immediately WITHOUT persisting its body — used for
   * one-time codes. The log row records template, recipient, status and
   * provider id only, so the code never touches the database.
   */
  async sendTransient(input: EnqueueInput): Promise<{ status: NotificationStatus; error?: string }> {
    await this.ensureTemplates();
    const template = this.templates.get(input.templateKey);
    if (!template || !template.enabled) {
      return { status: NotificationStatus.FAILED, error: 'template_unavailable' };
    }
    const recipient = input.phone ?? input.email ?? null;
    if (!recipient) return { status: NotificationStatus.FAILED, error: 'recipient_missing' };
    const rendered = this.render(template, input.variables);
    let status: NotificationStatus = NotificationStatus.SENT;
    let providerId: string | null = null;
    let error: string | null = null;
    try {
      if (template.channel === NotificationChannel.SMS) {
        providerId = (await this.sms.send(recipient, rendered.body)).messageId;
      } else {
        providerId = (await this.email.send({ to: recipient, subject: rendered.subject ?? 'رَدِ راه', text: rendered.body })).messageId;
      }
    } catch (caught) {
      status = NotificationStatus.FAILED;
      error = caught instanceof Error ? caught.message.slice(0, 500) : String(caught).slice(0, 500);
    }
    await this.prisma.notificationLog.create({
      data: {
        templateKey: input.templateKey,
        channel: template.channel,
        recipient,
        userId: input.userId ?? null,
        subject: rendered.subject,
        body: null,
        status,
        attempts: 1,
        maxAttempts: 1,
        providerId,
        lastError: error,
        sentAt: status === NotificationStatus.SENT ? new Date() : null,
        entityType: input.entityType,
        entityId: input.entityId,
      },
    });
    return { status, error: error ?? undefined };
  }

  /* -------------------------------- admin -------------------------------- */

  async adminList(query: QueryNotificationsDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.NotificationLogWhereInput = {};
    if (query.status) where.status = query.status as NotificationStatus;
    if (query.channel) where.channel = query.channel as NotificationChannel;
    if (query.templateKey) where.templateKey = query.templateKey;
    if (query.userId) where.userId = query.userId;
    const [total, items, counts] = await Promise.all([
      this.prisma.notificationLog.count({ where }),
      this.prisma.notificationLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
        include: { user: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } } },
      }),
      this.prisma.notificationLog.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    const byStatus: Record<string, number> = {};
    for (const group of counts) byStatus[group.status] = group._count._all;
    return {
      ...paginate(
        items.map((row) => ({
          id: row.id,
          templateKey: row.templateKey,
          channel: row.channel,
          recipient: maskRecipient(row.recipient),
          userId: row.userId,
          user: row.user ? { id: row.user.id, name: [row.user.firstName, row.user.lastName].filter(Boolean).join(' ') || null } : null,
          subject: row.subject,
          body: row.body,
          status: row.status,
          attempts: row.attempts,
          maxAttempts: row.maxAttempts,
          nextAttemptAt: row.nextAttemptAt,
          lastError: row.lastError,
          providerId: row.providerId,
          entityType: row.entityType,
          entityId: row.entityId,
          sentAt: row.sentAt,
          createdAt: row.createdAt,
        })),
        total,
        options,
      ),
      byStatus,
    };
  }

  async adminResend(id: string, actorId: string) {
    const row = await this.prisma.notificationLog.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('اعلان پیدا نشد.');
    if (!row.recipient) throw new BadRequestException('این اعلان گیرنده‌ای ندارد و قابل ارسال مجدد نیست.');
    // One-time content (OTP codes) is never stored, so it cannot be re-sent.
    if (row.body === null) throw new BadRequestException('محتوای این اعلان ذخیره نشده و قابل ارسال مجدد نیست.');
    const updated = await this.prisma.notificationLog.update({
      where: { id },
      data: {
        status: NotificationStatus.PENDING,
        attempts: 0,
        lastError: null,
        nextAttemptAt: new Date(),
      },
    });
    await this.audit.record('notification.resent', { userId: actorId, entityType: 'notification', entityId: id });
    return this.deliver(updated);
  }

  async listTemplates() {
    const rows = await this.prisma.notificationTemplate.findMany({ orderBy: [{ channel: 'asc' }, { key: 'asc' }] });
    return rows.map((row) => ({
      key: row.key,
      channel: row.channel,
      title: row.title,
      body: row.body,
      variables: row.variables,
      storeBody: row.storeBody,
      enabled: row.enabled,
      builtIn: row.builtIn,
      updatedAt: row.updatedAt,
    }));
  }

  async updateTemplate(key: string, dto: UpdateTemplateDto, actorId: string) {
    const existing = await this.prisma.notificationTemplate.findUnique({ where: { key } });
    if (!existing) throw new NotFoundException('قالب پیدا نشد.');
    const body = dto.body ?? existing.body;
    const used = [...body.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)].map((m) => m[1]);
    const title = dto.title !== undefined ? dto.title : existing.title;
    const usedInTitle = title ? [...title.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)].map((m) => m[1]) : [];
    const unknown = [...used, ...usedInTitle].filter((name) => !existing.variables.includes(name));
    if (unknown.length > 0) {
      // Reject placeholders the business flow never supplies: they would render empty.
      throw new BadRequestException(`متغیرهای ناشناخته در قالب: ${[...new Set(unknown)].join(', ')}`);
    }
    const updated = await this.prisma.notificationTemplate.update({
      where: { key },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.body !== undefined ? { body: dto.body } : {}),
        ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
      },
    });
    await this.reloadTemplates();
    await this.audit.record('notification.template_updated', { userId: actorId, entityType: 'notification_template', entityId: key, metadata: { fields: Object.keys(dto) } });
    return { key: updated.key, channel: updated.channel, title: updated.title, body: updated.body, variables: updated.variables, storeBody: updated.storeBody, enabled: updated.enabled, builtIn: updated.builtIn, updatedAt: updated.updatedAt };
  }

  /** Provider health for the admin panel — never includes credentials. */
  providerStatus() {
    return {
      sms: { provider: this.sms.name, configured: this.sms.name !== 'none' },
      email: { provider: this.email.name, configured: this.email.name !== 'none' },
      otpDelivery: this.config.get('OTP_DELIVERY', { infer: true }),
      workerEnabled: this.config.get('NOTIFICATION_WORKER', { infer: true }),
      maxAttempts: this.config.get('NOTIFICATION_MAX_ATTEMPTS', { infer: true }),
    };
  }

  now(): string {
    return formatJalaliDateTime(new Date());
  }
}

/** Masks phone numbers / e-mails in listings (full value stays on the row for retries). */
export function maskRecipient(recipient: string): string {
  if (!recipient) return '';
  if (recipient.includes('@')) {
    const [local, domain] = recipient.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
  }
  if (recipient.length >= 7) return `${recipient.slice(0, 4)}***${recipient.slice(-3)}`;
  return '***';
}

export { TEMPLATE_KEYS };
