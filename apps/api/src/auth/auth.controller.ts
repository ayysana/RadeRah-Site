import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/security/roles.decorator.js';
import {
  RolesGuard,
  type AuthenticatedRequest,
} from '../common/security/roles.guard.js';
import type { CurrentUser as CurrentUserType } from '../common/decorators/current-user.decorator.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { Role } from '../generated/prisma/enums.js';
import { AuthService } from './auth.service.js';
import { AdminLoginDto } from './dto/admin-login.dto.js';
import { RecoverDto } from './dto/recover.dto.js';
import { RequestOtpDto } from './dto/request-otp.dto.js';
import { TotpEnableDto } from './dto/totp-enable.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { VerifyOtpDto } from './dto/verify-otp.dto.js';

/**
 * Identity & authentication endpoints. All authorization is decided
 * server-side (SessionGuard + RolesGuard); the frontend only mirrors it.
 */
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /* ------------------------------ students ------------------------------ */

  /** Requests an OTP for a phone number (public, rate limited). */
  @Post('otp/request')
  @HttpCode(200)
  async requestOtp(@Body() dto: RequestOtpDto, @Req() request: AuthenticatedRequest) {
    return this.auth.requestOtp(dto.phone, request);
  }

  /** Verifies the OTP — signs the student in and sets the session cookie. */
  @Post('otp/verify')
  @HttpCode(200)
  async verifyOtp(
    @Body() dto: VerifyOtpDto,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    const profile = await this.auth.verifyOtp(
      dto.phone,
      dto.code,
      dto.name,
      request,
      response,
    );
    response.json({ user: profile });
  }

  /* ------------------------------ staff ------------------------------ */

  /** Staff login with Argon2id password (+ TOTP once enabled). */
  @Post('admin/login')
  @HttpCode(200)
  async adminLogin(
    @Body() dto: AdminLoginDto,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    const profile = await this.auth.adminLogin(
      dto.email,
      dto.password,
      dto.totpCode,
      request,
      response,
    );
    response.json({ user: profile });
  }

  /** MFA recovery with a one-time recovery code. */
  @Post('mfa/recover')
  @HttpCode(200)
  async recover(
    @Body() dto: RecoverDto,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    const profile = await this.auth.recover(
      dto.email,
      dto.password,
      dto.recoveryCode,
      request,
      response,
    );
    response.json({ user: profile });
  }

  /* --------------------------- authenticated --------------------------- */

  /** Current profile (also used by the frontend to restore sessions). */
  @Get('me')
  @UseGuards(SessionGuard, RolesGuard)
  async me(@CurrentUser() user: CurrentUserType) {
    return { user: await this.auth.me(user.id) };
  }

  /** Updates the caller's display name and e-mail address. */
  @Patch('me')
  @UseGuards(SessionGuard, RolesGuard)
  async updateMe(
    @CurrentUser() user: CurrentUserType,
    @Body() dto: UpdateProfileDto,
  ) {
    return { user: await this.auth.updateProfile(user.id, dto) };
  }

  /** Signs out: revokes the session and clears the cookies. */
  @Post('logout')
  @HttpCode(200)
  @UseGuards(SessionGuard, RolesGuard)
  async logout(
    @CurrentUser() user: CurrentUserType,
    @CurrentUser('session') session: { id: string },
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    await this.auth.logout(user.id, session.id, request, response);
    response.json({ ok: true });
  }

  /** Active sessions of the caller (device bookkeeping). */
  @Get('sessions')
  @UseGuards(SessionGuard, RolesGuard)
  async sessions(@CurrentUser() user: CurrentUserType) {
    return { sessions: await this.auth.listSessions(user.id) };
  }

  /** Revokes one of the caller's other sessions. */
  @Delete('sessions/:id')
  @UseGuards(SessionGuard, RolesGuard)
  async revokeSession(
    @CurrentUser() user: CurrentUserType,
    @Param('id') sessionId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.auth.revokeSession(user.id, sessionId, request);
    return { ok: true };
  }

  /* ------------------------------ TOTP ------------------------------ */

  /** Starts TOTP enrollment for the authenticated staff member. */
  @Post('mfa/totp/setup')
  @HttpCode(200)
  @Roles(Role.EDITOR)
  @UseGuards(SessionGuard, RolesGuard)
  async startTotpEnrollment(
    @CurrentUser() user: CurrentUserType,
    @CurrentUser('session') session: { id: string },
    @Req() request: AuthenticatedRequest,
  ) {
    return this.auth.startTotpEnrollment(user.id, session.id, request);
  }

  /** Completes enrollment and returns recovery codes exactly once. */
  @Post('mfa/totp/enable')
  @HttpCode(200)
  @Roles(Role.EDITOR)
  @UseGuards(SessionGuard, RolesGuard)
  async enableTotp(
    @CurrentUser() user: CurrentUserType,
    @CurrentUser('session') session: { id: string },
    @Body() dto: TotpEnableDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.auth.enableTotp(user.id, session.id, dto.code, request);
  }
}
