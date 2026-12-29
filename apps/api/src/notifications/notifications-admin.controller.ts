import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CurrentUser,
  type CurrentUser as CurrentUserType,
} from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/security/roles.decorator.js';
import { RolesGuard } from '../common/security/roles.guard.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { Role } from '../generated/prisma/enums.js';
import {
  QueryNotificationsDto,
  TestNotificationDto,
  UpdateNotificationTemplateDto,
} from './dto/notification.dto.js';
import { NotificationsService } from './notifications.service.js';

@Controller({ path: 'admin/notifications', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
export class NotificationsAdminController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('status')
  @Roles(Role.ADMIN)
  status() {
    return this.notifications.status();
  }

  @Get('templates')
  @Roles(Role.ADMIN)
  templates() {
    return this.notifications.listTemplates();
  }

  @Patch('templates/:key')
  @Roles(Role.ADMIN)
  updateTemplate(
    @Param('key') key: string,
    @Body() dto: UpdateNotificationTemplateDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.notifications.updateTemplate(key, dto, user.id);
  }

  @Get()
  @Roles(Role.ADMIN)
  list(@Query() query: QueryNotificationsDto) {
    return this.notifications.listNotifications(query);
  }

  @Post('test')
  @HttpCode(200)
  @Roles(Role.ADMIN)
  test(
    @Body() dto: TestNotificationDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.notifications.sendTest(dto, user.id);
  }

  @Post(':id/retry')
  @HttpCode(200)
  @Roles(Role.ADMIN)
  retry(@Param('id') id: string, @CurrentUser() user: CurrentUserType) {
    return this.notifications.retry(id, user.id);
  }

  @Post(':id/resend')
  @HttpCode(200)
  @Roles(Role.ADMIN)
  resend(@Param('id') id: string, @CurrentUser() user: CurrentUserType) {
    return this.notifications.resend(id, user.id);
  }
}
