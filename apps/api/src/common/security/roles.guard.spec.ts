import { ExecutionContext } from '@nestjs/common';
import { Role } from '../../generated/prisma/enums.js';
import { ROLE_RANK, RolesGuard, roleAtLeast } from './roles.guard.js';

describe('RBAC hierarchy', () => {
  it('orders roles STUDENT < EDITOR < ADMIN < SUPERADMIN', () => {
    expect(ROLE_RANK[Role.STUDENT]).toBeLessThan(ROLE_RANK[Role.EDITOR]);
    expect(ROLE_RANK[Role.EDITOR]).toBeLessThan(ROLE_RANK[Role.ADMIN]);
    expect(ROLE_RANK[Role.ADMIN]).toBeLessThan(ROLE_RANK[Role.SUPERADMIN]);
  });

  it('satisfies a minimum role at or above it', () => {
    expect(roleAtLeast(Role.STUDENT, Role.STUDENT)).toBe(true);
    expect(roleAtLeast(Role.ADMIN, Role.EDITOR)).toBe(true);
    expect(roleAtLeast(Role.SUPERADMIN, Role.ADMIN)).toBe(true);
  });

  it('does not satisfy a higher requirement', () => {
    expect(roleAtLeast(Role.STUDENT, Role.EDITOR)).toBe(false);
    expect(roleAtLeast(Role.EDITOR, Role.ADMIN)).toBe(false);
    expect(roleAtLeast(Role.ADMIN, Role.SUPERADMIN)).toBe(false);
  });
});

describe('RolesGuard', () => {
  const reflector = {
    getAllAndOverride(): Role[] {
      return [Role.ADMIN];
    },
  };
  const guard = new RolesGuard(reflector as never);

  const makeContext = (user: { id: string; role: Role } | undefined) => {
    const request: Record<string, unknown> = { user };
    return {
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => function handler() {},
      getClass: () => class Handler {},
    } as unknown as ExecutionContext;
  };

  it('rejects unauthenticated requests with 401', () => {
    expect(() => guard.canActivate(makeContext(undefined))).toThrow(
      /Authentication required/,
    );
  });

  it('rejects a role below the requirement with 403', () => {
    expect(() =>
      guard.canActivate(makeContext({ id: 'u1', role: Role.STUDENT })),
    ).toThrow(/Insufficient role/);
    expect(() =>
      guard.canActivate(makeContext({ id: 'u1', role: Role.EDITOR })),
    ).toThrow(/Insufficient role/);
  });

  it('allows the requirement and everything above it', () => {
    expect(guard.canActivate(makeContext({ id: 'u1', role: Role.ADMIN }))).toBe(
      true,
    );
    expect(
      guard.canActivate(makeContext({ id: 'u1', role: Role.SUPERADMIN })),
    ).toBe(true);
  });
});
