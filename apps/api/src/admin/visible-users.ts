import { Role } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';

export const visibleUsers: Prisma.UserWhereInput = {
  OR: [
    { role: { not: Role.STUDENT } },
    { lastLoginAt: { not: null } },
    { firstName: { not: null } },
    { lastName: { not: null } },
    { email: { not: null } },
  ],
};
