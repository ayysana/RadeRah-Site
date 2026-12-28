import {
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import {
  CurrentUser,
  type CurrentUser as CurrentUserType,
} from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/security/roles.decorator.js';
import { RolesGuard } from '../common/security/roles.guard.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { Role } from '../generated/prisma/enums.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { QueryLicensesDto } from './dto/spotplayer.dto.js';
import { SpotplayerService } from './spotplayer.service.js';

/**
 * Public SpotPlayer support endpoints.
 *
 * `GET /spotplayer/cookie` mirrors the official `/spotx` cookie-sync flow
 * (https://spotplayer.ir/help/api): the official web player calls this URL
 * to refresh the browser's `X` cookie. It relays an opaque player token and
 * requires no authentication.
 */
@Controller({ path: 'spotplayer', version: '1' })
export class SpotplayerController {
  constructor(
    private readonly spotplayer: SpotplayerService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  @Get('cookie')
  async cookie(
    @Req() req: Request & { cookies?: Record<string, string> },
    @Res() res: Response,
    @Query('f') force?: string,
  ): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    const current = req.cookies?.X;
    const value = await this.spotplayer.refreshCookie(current, Boolean(force));
    if (!value) {
      res.status(502).end();
      return;
    }
    const isProd =
      this.config.get('NODE_ENV', { infer: true }) === 'production';
    const domain =
      this.config.get('SPOTPLAYER_COOKIE_DOMAIN', { infer: true }) || undefined;
    res.cookie('X', value, {
      maxAge: 400 * 24 * 60 * 60 * 1000,
      domain,
      secure: isProd,
      httpOnly: false,
      sameSite: 'lax',
      path: '/',
    });
    res.status(200).end();
  }
}

/**
 * Authorized video access for enrolled students. Returns a student-specific
 * SpotPlayer license so the official web player can stream the lesson. The
 * enrollment entitlement is enforced server-side.
 */
@Controller({ path: 'courses', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
export class SpotplayerPlayerController {
  constructor(private readonly spotplayer: SpotplayerService) {}

  @Get(':slug/lessons/:lessonId/player')
  @Roles(Role.STUDENT)
  player(
    @Param('slug') slug: string,
    @Param('lessonId') lessonId: string,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.spotplayer.getPlayerAccess(user.id, slug, lessonId);
  }
}

@Controller({ path: 'admin/spotplayer', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.ADMIN)
export class SpotplayerAdminController {
  constructor(private readonly spotplayer: SpotplayerService) {}

  @Get('status')
  status() {
    return this.spotplayer.status();
  }

  @Get('licenses')
  licenses(@Query() query: QueryLicensesDto) {
    return this.spotplayer.listAdminLicenses(query);
  }

  @Get('licenses/:id')
  license(@Param('id') id: string) {
    return this.spotplayer.getAdminLicense(id);
  }

  @Post('licenses/:id/revoke')
  @HttpCode(200)
  revoke(@Param('id') id: string, @CurrentUser() user: CurrentUserType) {
    return this.spotplayer.revokeLicense(id, user.id);
  }

  @Post('licenses/:id/recheck')
  @HttpCode(200)
  recheck(@Param('id') id: string, @CurrentUser() user: CurrentUserType) {
    return this.spotplayer.recheckLicense(id, user.id);
  }

  @Post('courses/:courseId/verify')
  @HttpCode(200)
  verifyCourse(
    @Param('courseId') courseId: string,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.spotplayer.verifyCourse(courseId, user.id);
  }
}
