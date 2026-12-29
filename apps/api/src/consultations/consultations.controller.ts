import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CurrentUser,
  type CurrentUser as CurrentUserType,
} from '../common/decorators/current-user.decorator.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { ConsultationsService } from './consultations.service.js';
import {
  CreateBookingDto,
  QueryConsultantsDto,
  QuerySlotsDto,
} from './dto/consultations.dto.js';

/**
 * Public consultant discovery and student booking endpoints. The actual
 * booking transaction (seat + order) lives in PaymentsService.
 */
@Controller({ path: 'consultations', version: '1' })
export class ConsultationsController {
  constructor(private readonly consultations: ConsultationsService) {}

  /** Public: active consultants with their upcoming open-slot counts. */
  @Get('consultants')
  consultants(@Query() query: QueryConsultantsDto) {
    return this.consultations.listConsultants(query);
  }

  /** Public: one consultant's bookable slots with remaining capacity. */
  @Get('consultants/:id/slots')
  slots(@Param('id') id: string, @Query() query: QuerySlotsDto) {
    return this.consultations.consultantSlots(id, query);
  }

  /** Student: reserve a slot; a paid slot returns the order to pay. */
  @Post('bookings')
  @HttpCode(200)
  @UseGuards(SessionGuard)
  book(
    @CurrentUser() user: CurrentUserType,
    @Body() dto: CreateBookingDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.consultations.book(user.id, dto, idempotencyKey);
  }

  /** Student: own bookings with slot/consultant details. */
  @Get('bookings/mine')
  @UseGuards(SessionGuard)
  mine(@CurrentUser() user: CurrentUserType) {
    return this.consultations.myBookings(user.id);
  }

  /** Student: cancel an own booking (before the session starts). */
  @Post('bookings/:id/cancel')
  @HttpCode(200)
  @UseGuards(SessionGuard)
  cancel(@CurrentUser() user: CurrentUserType, @Param('id') id: string) {
    return this.consultations.cancelMyBooking(user.id, id);
  }
}
