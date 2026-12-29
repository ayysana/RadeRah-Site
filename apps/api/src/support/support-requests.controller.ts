import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { CurrentUser, type CurrentUser as CurrentUserType } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/security/roles.decorator.js';
import { RolesGuard, type AuthenticatedRequest } from '../common/security/roles.guard.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { Role } from '../generated/prisma/enums.js';
import { SupportRequestsService } from './support-requests.service.js';
import {
  CreateConsultationRequestDto,
  CreateContactMessageDto,
  CreateTicketDto,
  QuerySupportRequestsDto,
  UpdateSupportRequestDto,
} from './dto/support-requests.dto.js';

/** Public «تماس با ما» form (rate limited as a sensitive route; CSRF/Origin
 *  checks apply because it is a state-changing request). */
@Controller({ path: 'contact', version: '1' })
export class ContactController {
  constructor(private readonly support: SupportRequestsService) {}

  @Post()
  @HttpCode(200)
  create(@Body() dto: CreateContactMessageDto, @Req() request: AuthenticatedRequest) {
    return this.support.create(dto, request);
  }
}

/** Counselling requests of the signed-in student. */
@Controller({ path: 'consultations', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.STUDENT)
export class ConsultationsController {
  constructor(private readonly support: SupportRequestsService) {}

  @Post()
  @HttpCode(201)
  create(
    @Body() dto: CreateConsultationRequestDto,
    @CurrentUser() actor: CurrentUserType,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.support.createConsultation(dto, actor, request);
  }

  @Get('mine')
  mine(@CurrentUser() actor: CurrentUserType) {
    return this.support.mine(actor.id);
  }
}

/** Phase 14: dashboard support tickets of the signed-in student. */
@Controller({ path: 'support/tickets', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.STUDENT)
export class StudentTicketsController {
  constructor(private readonly support: SupportRequestsService) {}

  @Post()
  @HttpCode(200)
  create(
    @Body() dto: CreateTicketDto,
    @CurrentUser() actor: CurrentUserType,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.support.createTicket(dto, actor, request);
  }

  @Get('mine')
  mine(@CurrentUser() actor: CurrentUserType) {
    return this.support.tickets(actor.id);
  }
}

@Controller({ path: 'admin/contact', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.ADMIN)
export class SupportRequestsAdminController {
  constructor(private readonly support: SupportRequestsService) {}

  @Get()
  list(@Query() query: QuerySupportRequestsDto) {
    return this.support.list(query);
  }

  @Patch(':id')
  setStatus(
    @Param('id') id: string,
    @Body() dto: UpdateSupportRequestDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return this.support.setStatus(id, dto.status, actor.id, dto.reply);
  }
}
