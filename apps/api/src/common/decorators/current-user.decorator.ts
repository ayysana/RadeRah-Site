import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest } from '../security/roles.guard.js';

export interface CurrentUser {
  id: string;
  role: 'STUDENT' | 'EDITOR' | 'ADMIN' | 'SUPERADMIN';
  status: string;
}

/**
 * Injects the authenticated user resolved by SessionGuard. The session id
 * is exposed separately for session-management endpoints.
 */
export const CurrentUser = createParamDecorator(
  (data: 'user' | 'session' | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (data === 'session') {
      return request.session ?? { id: '' };
    }
    return request.user as CurrentUser;
  },
);
