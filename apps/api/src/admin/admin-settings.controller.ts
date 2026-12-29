import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  HttpCode,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, type CurrentUser as CurrentUserType } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/security/roles.decorator.js';
import { RolesGuard } from '../common/security/roles.guard.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { Role } from '../generated/prisma/enums.js';
import { AdminSettingsService } from './admin-settings.service.js';
import { UpdateSettingDto } from './dto/admin.dto.js';

@Controller({ path: 'admin/settings', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.ADMIN)
export class AdminSettingsController {
  constructor(private readonly settings: AdminSettingsService) {}

  @Get()
  async list() {
    return { settings: await this.settings.list() };
  }

  @Post(':key')
  @HttpCode(200)
  async set(
    @Param('key') key: string,
    @Body() dto: UpdateSettingDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return { setting: await this.settings.set(key, dto, actor) };
  }

  @Post(':key/reset')
  @HttpCode(200)
  async reset(@Param('key') key: string, @CurrentUser() actor: CurrentUserType) {
    return { setting: await this.settings.reset(key, actor) };
  }
}

/**
 * Read-only settings that the public website needs (support contacts,
 * …). Only keys flagged `public` in the registry are ever exposed.
 */
@Controller({ path: 'settings', version: '1' })
export class PublicSettingsController {
  constructor(private readonly settings: AdminSettingsService) {}

  @Get('public')
  async publicSettings() {
    return { settings: await this.settings.publicSettings() };
  }
}
