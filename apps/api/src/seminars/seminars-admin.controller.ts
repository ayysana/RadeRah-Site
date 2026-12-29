import {
  Body,
  Controller,
  Delete,
  Get,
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
import { Role, SeminarStatus } from '../generated/prisma/enums.js';
import { SeminarsService } from './seminars.service.js';
import {
  CreateSeminarDto,
  QueryRegistrationsDto,
  UpdateRegistrationStatusDto,
  UpdateSeminarDto,
} from './dto/seminars.dto.js';

/** Staff management of seminars and their registrations. */
@Controller({ path: 'admin', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.ADMIN)
export class SeminarsAdminController {
  constructor(private readonly seminars: SeminarsService) {}

  @Get('seminars')
  list(@Query() query: { status?: string; search?: string }) {
    return this.seminars.adminList(query);
  }

  @Post('seminars')
  create(@Body() dto: CreateSeminarDto, @CurrentUser() actor: CurrentUserType) {
    return this.seminars.adminCreate(dto, actor.id);
  }

  @Patch('seminars/:id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateSeminarDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return this.seminars.adminUpdate(id, dto, actor.id);
  }

  @Post('seminars/:id/publish')
  publish(@Param('id') id: string, @CurrentUser() actor: CurrentUserType) {
    return this.seminars.adminSetStatus(id, SeminarStatus.PUBLISHED, actor.id);
  }

  @Post('seminars/:id/archive')
  archive(@Param('id') id: string, @CurrentUser() actor: CurrentUserType) {
    return this.seminars.adminSetStatus(id, SeminarStatus.ARCHIVED, actor.id);
  }

  @Delete('seminars/:id')
  remove(@Param('id') id: string, @CurrentUser() actor: CurrentUserType) {
    return this.seminars.adminDelete(id, actor.id);
  }

  @Get('seminars/:id/registrations')
  registrations(@Param('id') id: string, @Query() query: QueryRegistrationsDto) {
    return this.seminars.adminListRegistrations(id, query);
  }

  @Patch('seminar-registrations/:id')
  updateRegistration(
    @Param('id') id: string,
    @Body() dto: UpdateRegistrationStatusDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return this.seminars.adminUpdateRegistration(id, dto, actor.id);
  }
}
