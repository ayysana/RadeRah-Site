import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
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
import { AdminService } from './admin.service.js';
import {
  CreateStaffDto,
  QueryAuditLogsDto,
  QueryUsersDto,
  UpdateSettingDto,
  UpdateStaffDto,
  UpdateUserDto,
} from './dto/admin.dto.js';

@Controller({ path: 'admin', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  /* ------------------------------ overview ------------------------------ */

  @Get('stats')
  @Roles(Role.ADMIN)
  stats() {
    return this.admin.stats();
  }

  /* ------------------------------ users ------------------------------ */

  @Get('users')
  @Roles(Role.ADMIN)
  listUsers(@Query() query: QueryUsersDto) {
    return this.admin.listUsers(query);
  }

  @Get('users/:id')
  @Roles(Role.ADMIN)
  getUser(@Param('id') id: string) {
    return this.admin.getUser(id);
  }

  @Patch('users/:id')
  @Roles(Role.ADMIN)
  updateUser(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.admin.updateUser(id, dto, user);
  }

  @Post('users/:id/revoke-sessions')
  @HttpCode(200)
  @Roles(Role.ADMIN)
  revokeSessions(
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.admin.revokeUserSessions(id, user);
  }

  /* ------------------------------ staff ------------------------------ */

  @Get('staff')
  @Roles(Role.ADMIN)
  listStaff(@Query() query: QueryUsersDto) {
    return this.admin.listStaff(query);
  }

  @Post('staff')
  @Roles(Role.ADMIN)
  createStaff(
    @Body() dto: CreateStaffDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.admin.createStaff(dto, user);
  }

  @Patch('staff/:id')
  @Roles(Role.ADMIN)
  updateStaff(
    @Param('id') id: string,
    @Body() dto: UpdateStaffDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.admin.updateStaff(id, dto, user);
  }

  @Delete('staff/:id')
  @Roles(Role.SUPERADMIN)
  deleteStaff(
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.admin.deleteStaff(id, user);
  }

  /* ------------------------------ audit ------------------------------ */

  @Get('audit-logs')
  @Roles(Role.ADMIN)
  auditLogs(@Query() query: QueryAuditLogsDto) {
    return this.admin.listAuditLogs(query);
  }

  /* ------------------------------ settings ------------------------------ */

  @Get('settings')
  @Roles(Role.ADMIN)
  settings() {
    return this.admin.listSettings();
  }

  @Put('settings/:key')
  @Roles(Role.ADMIN)
  upsertSetting(
    @Param('key') key: string,
    @Body() dto: UpdateSettingDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.admin.upsertSetting(key, dto, user);
  }

  @Delete('settings/:key')
  @Roles(Role.ADMIN)
  deleteSetting(
    @Param('key') key: string,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.admin.deleteSetting(key, user);
  }
}
