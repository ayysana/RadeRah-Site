import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, type CurrentUser as CurrentUserType } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/security/roles.decorator.js';
import { RolesGuard } from '../common/security/roles.guard.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { Role } from '../generated/prisma/enums.js';
import { NotificationService } from './notification.service.js';
import { SMS_PROVIDER, type SmsProvider } from './providers/sms.provider.js';
import { EMAIL_PROVIDER, type EmailProvider } from './providers/email.provider.js';
import { normalizeIranianMobile } from '../common/phone.js';
import { AuditService } from '../common/audit/audit.service.js';
import { formatJalaliDateTime } from '../common/jalali.js';
import {
  QueryNotificationsDto,
  SendTestNotificationDto,
  UpdateTemplateDto,
} from './dto/notification.dto.js';

/**
 * Notification administration: delivery log (with retries), templates and
 * provider status. Credentials are never exposed — only provider names.
 */
@Controller({ path: 'admin/notifications', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.ADMIN)
export class NotificationAdminController {
  constructor(
    private readonly notifications: NotificationService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
    private readonly audit: AuditService,
  ) {}

  @Get()
  list(@Query() query: QueryNotificationsDto) {
    return this.notifications.adminList(query);
  }

  @Get('status')
  status() {
    return this.notifications.providerStatus();
  }

  @Post('dispatch')
  @HttpCode(200)
  async dispatch() {
    return this.notifications.dispatchDue();
  }

  @Post(':id/resend')
  @HttpCode(200)
  async resend(@Param('id') id: string, @CurrentUser() actor: CurrentUserType) {
    await this.notifications.adminResend(id, actor.id);
    return { ok: true };
  }

  @Get('templates')
  async templates() {
    return { templates: await this.notifications.listTemplates() };
  }

  @Patch('templates/:key')
  async updateTemplate(
    @Param('key') key: string,
    @Body() dto: UpdateTemplateDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return { template: await this.notifications.updateTemplate(key, dto, actor.id) };
  }

  /** Sends a sample message to a phone/e-mail through the live providers. */
  @Post('test')
  @HttpCode(200)
  @Roles(Role.SUPERADMIN)
  async sendTest(@Body() dto: SendTestNotificationDto, @CurrentUser() actor: CurrentUserType) {
    const channel = dto.to.includes('@') ? 'EMAIL' : 'SMS';
    const text = `پیام آزمایشی از رَدِ راه — ${formatJalaliDateTime(new Date())}`;
    try {
      if (channel === 'SMS') {
        const phone = normalizeIranianMobile(dto.to);
        if (!phone) return { ok: false, channel, error: 'شماره موبایل معتبر نیست.' };
        const result = await this.sms.send(phone, text);
        return { ok: true, channel, provider: this.sms.name, messageId: result.messageId };
      }
      const result = await this.email.send({
        to: dto.to,
        subject: 'پیام آزمایشی از رَدِ راه',
        text,
        html: `<p>${text}</p>`,
      });
      return { ok: true, channel, provider: this.email.name, messageId: result.messageId };
    } catch (error) {
      await this.audit.record('notification.test_failed', {
        userId: actor.id,
        entityType: 'notification',
        metadata: { channel },
      });
      return {
        ok: false,
        channel,
        error: error instanceof Error ? error.message : 'خطای ناشناخته',
      };
    }
  }

}
