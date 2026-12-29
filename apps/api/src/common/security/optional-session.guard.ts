import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { SessionService } from '../../auth/session.service.js';
import type { AuthenticatedRequest } from './roles.guard.js';
import { SESSION_COOKIE } from './session.guard.js';

/**
 * Attaches the authenticated user when a valid session cookie is present,
 * but never rejects anonymous requests. Used by public endpoints whose
 * response is enriched for signed-in students (e.g. course detail shows
 * enrollment state and progress).
 */
@Injectable()
export class OptionalSessionGuard implements CanActivate {
  constructor(private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest & { cookies?: Record<string, string> }>();
    const token = request.cookies?.[SESSION_COOKIE];
    if (!token) return true;
    const resolved = await this.sessions.validateSession(token);
    if (resolved) {
      request.user = {
        id: resolved.user.id,
        role: resolved.user.role,
        status: resolved.user.status,
      };
      request.session = { id: resolved.session.id };
    }
    return true;
  }
}
