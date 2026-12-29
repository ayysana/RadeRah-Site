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
import { OptionalSessionGuard } from '../common/security/optional-session.guard.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { SeminarsService } from './seminars.service.js';
import { QuerySeminarsDto } from './dto/seminars.dto.js';

/** Public seminar catalog and student registration endpoints. */
@Controller({ path: 'seminars', version: '1' })
export class SeminarsController {
  constructor(private readonly seminars: SeminarsService) {}

  /** Public: published seminars with remaining capacity. */
  @Get()
  list(@Query() query: QuerySeminarsDto) {
    return this.seminars.list(query);
  }

  /** Public: seminar detail (own registration state when signed in). */
  @Get(':slug')
  @UseGuards(OptionalSessionGuard)
  detail(@Param('slug') slug: string, @CurrentUser() user?: CurrentUserType) {
    return this.seminars.detail(slug, user?.id);
  }

  /** Student: register for a seminar; paid seats return the order to pay. */
  @Post(':id/register')
  @HttpCode(200)
  @UseGuards(SessionGuard)
  register(
    @CurrentUser() user: CurrentUserType,
    @Param('id') id: string,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.seminars.register(user.id, id, idempotencyKey);
  }

  /** Student: own registrations (dashboard «سمینارهای من»). */
  @Get('mine/registrations')
  @UseGuards(SessionGuard)
  mine(@CurrentUser() user: CurrentUserType) {
    return this.seminars.myRegistrations(user.id);
  }

  /** Student: cancel an own registration before the seminar. */
  @Post('registrations/:id/cancel')
  @HttpCode(200)
  @UseGuards(SessionGuard)
  cancel(@CurrentUser() user: CurrentUserType, @Param('id') id: string) {
    return this.seminars.cancelMyRegistration(user.id, id);
  }
}
