import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { SessionService } from '../../auth/session.service.js';
import type { AuthenticatedRequest } from './roles.guard.js';

export const SESSION_COOKIE = 'raderah_session';

/**
 * Resolves the session cookie, loads and validates the server-side session
 * (signature: only the SHA-256 hash of the token is ever stored), and
 * attaches { user, session } to the request for downstream guards,
 * controllers and decorators.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<
      AuthenticatedRequest & { cookies?: Record<string, string> }
    >();
    const token = request.cookies?.[SESSION_COOKIE];
    if (!token) {
      throw new UnauthorizedException('Authentication required');
    }

    const resolved = await this.sessions.validateSession(token);
    if (!resolved) {
      throw new UnauthorizedException(
        'Session expired or invalid — please sign in again',
      );
    }

    request.user = {
      id: resolved.user.id,
      role: resolved.user.role,
      status: resolved.user.status,
    };
    request.session = { id: resolved.session.id };
    return true;
  }
}
