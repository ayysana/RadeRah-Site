import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
import { EnrollmentsService } from './enrollments.service.js';
import {
  AdminCreateEnrollmentDto,
  AdminUpdateEnrollmentDto,
  EnrollDto,
  QueryEnrollmentsDto,
  UpdateProgressDto,
} from './dto/enrollment.dto.js';

@Controller({ path: 'enrollments', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
export class EnrollmentsController {
  constructor(private readonly enrollments: EnrollmentsService) {}

  @Post()
  @HttpCode(201)
  enroll(@CurrentUser() user: CurrentUserType, @Body() dto: EnrollDto) {
    return this.enrollments.enrollFree(user.id, dto.courseId);
  }

  @Get('me')
  mine(@CurrentUser() user: CurrentUserType) {
    return this.enrollments.listMine(user.id);
  }

  @Get('me/:courseId')
  detail(
    @CurrentUser() user: CurrentUserType,
    @Param('courseId') courseId: string,
  ) {
    return this.enrollments.getMine(user.id, courseId);
  }

  @Post(':courseId/progress')
  @HttpCode(200)
  progress(
    @CurrentUser() user: CurrentUserType,
    @Param('courseId') courseId: string,
    @Body() dto: UpdateProgressDto,
  ) {
    return this.enrollments.updateProgress(user.id, courseId, dto);
  }
}

@Controller({ path: 'admin/enrollments', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.ADMIN)
export class EnrollmentsAdminController {
  constructor(private readonly enrollments: EnrollmentsService) {}

  @Get()
  list(@Query() query: QueryEnrollmentsDto) {
    return this.enrollments.listAdmin(query);
  }

  @Post()
  @HttpCode(201)
  create(
    @Body() dto: AdminCreateEnrollmentDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.enrollments.adminCreate(dto, user.id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: AdminUpdateEnrollmentDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.enrollments.adminUpdate(id, dto, user.id);
  }

  @Delete(':id')
  remove(
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.enrollments.adminDelete(id, user.id);
  }
}
