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
import { Role } from '../generated/prisma/enums.js';
import { ConsultationsService } from './consultations.service.js';
import {
  CreateConsultantDto,
  CreateSlotsDto,
  QueryBookingsDto,
  UpdateBookingStatusDto,
  UpdateConsultantDto,
  UpdateSlotDto,
} from './dto/consultations.dto.js';

/** Staff management of consultants, their schedules and bookings. */
@Controller({ path: 'admin', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.ADMIN)
export class ConsultationsAdminController {
  constructor(private readonly consultations: ConsultationsService) {}

  /* ------------------------------ consultants ------------------------------ */

  @Get('consultants')
  list(@Query() query: { search?: string; includeInactive?: string }) {
    return this.consultations.adminListConsultants({
      search: query.search,
      includeInactive: query.includeInactive === 'true',
    });
  }

  @Post('consultants')
  create(
    @Body() dto: CreateConsultantDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return this.consultations.adminCreateConsultant(dto, actor.id);
  }

  @Patch('consultants/:id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateConsultantDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return this.consultations.adminUpdateConsultant(id, dto, actor.id);
  }

  @Delete('consultants/:id')
  remove(@Param('id') id: string, @CurrentUser() actor: CurrentUserType) {
    return this.consultations.adminDeleteConsultant(id, actor.id);
  }

  /* -------------------------------- slots -------------------------------- */

  @Get('consultants/:id/slots')
  slots(
    @Param('id') id: string,
    @Query() query: { status?: string; page?: number; limit?: number },
  ) {
    return this.consultations.adminListSlots(id, query);
  }

  @Post('consultants/:id/slots')
  createSlots(
    @Param('id') id: string,
    @Body() dto: CreateSlotsDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return this.consultations.adminCreateSlots(id, dto, actor.id);
  }

  @Patch('consultation-slots/:id')
  updateSlot(
    @Param('id') id: string,
    @Body() dto: UpdateSlotDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return this.consultations.adminUpdateSlot(id, dto, actor.id);
  }

  @Delete('consultation-slots/:id')
  deleteSlot(@Param('id') id: string, @CurrentUser() actor: CurrentUserType) {
    return this.consultations.adminDeleteSlot(id, actor.id);
  }

  /* ------------------------------- bookings ------------------------------- */

  @Get('consultations/bookings')
  bookings(@Query() query: QueryBookingsDto) {
    return this.consultations.adminListBookings(query);
  }

  @Patch('consultations/bookings/:id')
  updateBooking(
    @Param('id') id: string,
    @Body() dto: UpdateBookingStatusDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return this.consultations.adminUpdateBooking(id, dto, actor.id);
  }
}
