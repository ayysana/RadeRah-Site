import { SetMetadata } from '@nestjs/common';
import { Role } from '../../generated/prisma/enums.js';

export const ROLES_KEY = 'roles';

/**
 * Marks a route as requiring one of the given roles. Enforced server-side
 * by RolesGuard — the frontend never decides authorization.
 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
