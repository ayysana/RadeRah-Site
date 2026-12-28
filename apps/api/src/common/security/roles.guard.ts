import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { Role } from '../../generated/prisma/enums.js';
import { ROLES_KEY } from './roles.decorator.js';

/**
 * Role hierarchy for authorization checks: a role satisfies a requirement
 * when it is at or above it, so @Roles(Role.EDITOR) is also open to
 * ADMIN and SUPERADMIN.
 */
export const ROLE_RANK: Record<Role, number> = {
  [Role.STUDENT]: 0,
  [Role.EDITOR]: 1,
  [Role.ADMIN]: 2,
  [Role.SUPERADMIN]: 3,
};

export function roleAtLeast(role: Role, minimum: Role): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    role: Role;
    status: string;
  };
  session?: {
    id: string;
  };
}

/**
 * Server-side role-based access control. Runs after SessionGuard — a
 * request without an authenticated user is rejected with 401, and a user
 * whose role does not satisfy the route requirement with 403.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required =
      this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }

    if (required.length === 0) {
      return true; // authenticated, no specific role required
    }

    const minimum = required[0];
    if (!roleAtLeast(user.role, minimum)) {
      throw new ForbiddenException('Insufficient role');
    }
    return true;
  }
}
