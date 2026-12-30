import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hash } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { paginate, pageOptions } from '../common/pagination.js';
import {
  base32Encode,
  encryptSecret,
  generateRecoveryCode,
  hmacHex,
  totpUri,
} from '../common/crypto.js';
import { Role, UserStatus } from '../generated/prisma/enums.js';
import { NotificationService } from '../notifications/notification.service.js';
import { formatJalaliDateTime } from '../common/jalali.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { visibleUsers } from './visible-users.js';
import {
  CreateStaffDto,
  QueryUsersDto,
  RotateStaffCredentialsDto,
  UpdateStaffDto,
  UpdateUserDto,
} from './dto/admin.dto.js';

const STAFF_ROLES: Role[] = [Role.EDITOR, Role.ADMIN, Role.SUPERADMIN];
const ROLE_FA: Record<Role, string> = { STUDENT: 'دانشجو', EDITOR: 'ویراستار', ADMIN: 'مدیر', SUPERADMIN: 'سوپرادمین' };
/** Argon2id parameters identical to the bootstrap CLI. */
const ARGON2 = { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export interface StaffCredentials {
  email: string;
  password: string;
  totpSecret: string;
  otpauthUri: string;
  recoveryCodes: string[];
}

const userSelect = {
  id: true,
  email: true,
  phone: true,
  firstName: true,
  lastName: true,
  role: true,
  status: true,
  totpEnabled: true,
  createdAt: true,
  lastLoginAt: true,
  lockedUntil: true,
} as const;

function displayName(user: { firstName: string | null; lastName: string | null }): string | null {
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || null;
}

/**
 * Student and staff administration. Every mutation is authorized
 * server-side against the actor's role (see canManage) and recorded in the
 * audit log. Credentials are generated here and returned exactly once.
 */
@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly notifications: NotificationService,
  ) {}

  /* ------------------------------ students ------------------------------ */

  async listUsers(query: QueryUsersDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.UserWhereInput = { AND: [visibleUsers] };
    if (query.role) where.role = query.role;
    if (query.status) where.status = query.status;
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { phone: { contains: search.replace(/\s+/g, '') } },
        { email: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
      ];
    }
    const orderBy: Prisma.UserOrderByWithRelationInput[] =
      query.sort === 'oldest'
        ? [{ createdAt: 'asc' }]
        : query.sort === 'name'
          ? [{ firstName: 'asc' }, { lastName: 'asc' }]
          : [{ createdAt: 'desc' }];

    const [total, items] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy,
        skip: options.skip,
        take: options.take,
        select: {
          ...userSelect,
          _count: { select: { enrollments: true, orders: true, sessions: true } },
        },
      }),
    ]);
    return paginate(
      items.map((user) => ({
        ...user,
        name: displayName(user),
        activeSessions: user._count.sessions,
        enrollmentCount: user._count.enrollments,
        orderCount: user._count.orders,
        _count: undefined,
      })),
      total,
      options,
    );
  }

  async getUser(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        ...userSelect,
        failedLoginAttempts: true,
        authVersion: true,
        _count: { select: { enrollments: true, orders: true, sessions: true, reviews: true } },
      },
    });
    if (!user) throw new NotFoundException('کاربر پیدا نشد.');
    const [enrollments, orders, activeSessions, licenses] = await Promise.all([
      this.prisma.enrollment.findMany({
        where: { userId: id },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { course: { select: { id: true, title: true, slug: true } } },
      }),
      this.prisma.order.findMany({
        where: { userId: id },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { id: true, orderNumber: true, status: true, total: true, createdAt: true, paidAt: true },
      }),
      this.prisma.session.count({
        where: { userId: id, revokedAt: null, expiresAt: { gt: new Date() } },
      }),
      this.prisma.spotPlayerLicense.findMany({
        where: { userId: id },
        select: { id: true, status: true, expiresAt: true, course: { select: { title: true } } },
      }),
    ]);
    return {
      ...user,
      name: displayName(user),
      _count: undefined,
      activeSessions,
      counts: user._count,
      enrollments,
      orders,
      licenses,
    };
  }

  /**
   * Updates a student's profile/status (and, for higher-privileged actors,
   * any account). Role changes are not allowed here — staff roles are
   * managed through the staff endpoints, which also provision credentials.
   */
  async updateUser(id: string, dto: UpdateUserDto, actor: { id: string; role: Role }) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('کاربر پیدا نشد.');
    this.canManage(actor, user, 'ویرایش');

    if (id === actor.id && dto.status === UserStatus.DISABLED) {
      throw new ConflictException('نمی‌توانی حساب خودت را مسدود کنی.');
    }
    const data: Prisma.UserUpdateInput = {};
    if (dto.firstName !== undefined) data.firstName = dto.firstName.trim();
    if (dto.lastName !== undefined) data.lastName = dto.lastName?.trim() || null;
    if (dto.status !== undefined) {
      data.status = dto.status;
      if (dto.status === UserStatus.DISABLED) {
        // Disabling ends every live session immediately.
        await this.prisma.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    }
    const updated = await this.prisma.user.update({ where: { id }, data, select: userSelect });
    if (dto.status === UserStatus.DISABLED) {
      await this.notifications.enqueueAndDispatch({
        templateKey: 'security.account_disabled',
        userId: id,
        entityType: 'user',
        entityId: id,
      }).catch(() => undefined);
    }
    await this.audit.record('admin.user_updated', {
      userId: actor.id,
      entityType: 'user',
      entityId: id,
      metadata: {
        fields: Object.keys(dto).filter((key) => dto[key as keyof UpdateUserDto] !== undefined),
        status: dto.status,
      },
    });
    return { ...updated, name: displayName(updated) };
  }

  async revokeSessions(id: string, actor: { id: string; role: Role }) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('کاربر پیدا نشد.');
    this.canManage(actor, user, 'بستن نشست‌های');
    const result = await this.prisma.session.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    // Bump authVersion so any in-flight validation also fails.
    await this.prisma.user.update({ where: { id }, data: { authVersion: { increment: 1 } } });
    await this.audit.record('admin.user_sessions_revoked', {
      userId: actor.id,
      entityType: 'user',
      entityId: id,
      metadata: { revoked: result.count },
    });
    return { ok: true, revoked: result.count };
  }

  /* -------------------------------- staff -------------------------------- */

  async listStaff(query: QueryUsersDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.UserWhereInput = { role: { in: STAFF_ROLES } };
    if (query.status) where.status = query.status;
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
      ];
    }
    const [total, items] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: [{ role: 'desc' }, { createdAt: 'asc' }],
        skip: options.skip,
        take: options.take,
        select: { ...userSelect, _count: { select: { sessions: true } } },
      }),
    ]);
    return paginate(
      items.map((user) => ({
        ...user,
        name: displayName(user),
        activeSessions: user._count.sessions,
        _count: undefined,
      })),
      total,
      options,
    );
  }

  /**
   * Creates a staff account and returns one-time credentials: a temporary
   * Argon2id-hashed password, a TOTP secret (encrypted at rest) for the
   * authenticator app, and ten single-use recovery codes (stored hashed).
   */
  async createStaff(dto: CreateStaffDto, actor: { id: string; role: Role }) {
    const target = dto.role as Role;
    if (!this.mayAssignRole(actor.role, target)) {
      throw new ForbiddenException('نقش درخواستی بالاتر از سطح دسترسی توست.');
    }
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('این ایمیل قبلاً ثبت شده است.');

    const credentials = this.generateCredentials(dto.email);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        firstName: dto.firstName.trim(),
        lastName: dto.lastName?.trim() || null,
        role: target,
        passwordHash: await hash(credentials.password, ARGON2),
        totpSecretEnc: encryptSecret(this.appSecret, credentials.totpSecret).ciphertext,
        totpEnabled: true,
        recoveryCodes: {
          create: credentials.recoveryCodes.map((code) => ({
            codeHash: hmacHex(this.appSecret, `rc:${code.toUpperCase()}`),
          })),
        },
      },
      select: userSelect,
    });
    await this.audit.record('admin.staff_created', {
      userId: actor.id,
      entityType: 'user',
      entityId: user.id,
      metadata: { email: dto.email, role: target },
    });
    // Instructions only — credentials are returned to the administrator,
    // never sent by e-mail.
    await this.notifications.enqueueAndDispatch({
      templateKey: 'security.staff_created',
      userId: user.id,
      variables: { name: displayName(user) ?? '', role: ROLE_FA[target] },
      entityType: 'user',
      entityId: user.id,
    }).catch(() => undefined);
    return { user: { ...user, name: displayName(user) }, credentials };
  }

  async updateStaff(id: string, dto: UpdateStaffDto, actor: { id: string; role: Role }) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user || !STAFF_ROLES.includes(user.role)) throw new NotFoundException('عضو کارکنان پیدا نشد.');
    this.canManage(actor, user, 'ویرایش');
    if (dto.role !== undefined && !this.mayAssignRole(actor.role, dto.role)) {
      throw new ForbiddenException('نمی‌توانی این نقش را اختصاص بدهی.');
    }
    if (id === actor.id && (dto.role !== undefined || dto.status !== undefined)) {
      throw new ConflictException('تغییر نقش یا وضعیت حساب خودت مجاز نیست.');
    }
    const losesSuperadmin = user.role === Role.SUPERADMIN && dto.role !== undefined && dto.role !== Role.SUPERADMIN;
    const getsDisabled = dto.status === UserStatus.DISABLED;
    if (user.role === Role.SUPERADMIN && (losesSuperadmin || getsDisabled)) {
      await this.assertNotLastSuperadmin(id);
    }

    const data: Prisma.UserUpdateInput = {};
    if (dto.firstName !== undefined) data.firstName = dto.firstName.trim();
    if (dto.lastName !== undefined) data.lastName = dto.lastName?.trim() || null;
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.status !== undefined) {
      data.status = dto.status;
      if (dto.status === UserStatus.DISABLED) {
        await this.prisma.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    }
    const updated = await this.prisma.user.update({ where: { id }, data, select: userSelect });
    await this.audit.record('admin.staff_updated', {
      userId: actor.id,
      entityType: 'user',
      entityId: id,
      metadata: {
        fields: Object.keys(dto).filter((key) => dto[key as keyof UpdateStaffDto] !== undefined),
        role: dto.role,
        status: dto.status,
      },
    });
    return { ...updated, name: displayName(updated) };
  }

  /**
   * Rotates a staff member's password and/or TOTP factor (same semantics
   * as the bootstrap CLI): new secrets are returned once, recovery codes
   * are regenerated and every active session is revoked.
   */
  async rotateStaffCredentials(
    id: string,
    dto: RotateStaffCredentialsDto,
    actor: { id: string; role: Role },
  ): Promise<{ user: { id: string; email: string | null; name: string | null }; credentials: StaffCredentials }> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user || !STAFF_ROLES.includes(user.role)) throw new NotFoundException('عضو کارکنان پیدا نشد.');
    this.canManage(actor, user, 'تغییر اعتبارنامهٔ');
    const rotatePassword = dto.rotatePassword ?? true;
    const rotateTotp = dto.rotateTotp ?? true;
    if (!rotatePassword && !rotateTotp) {
      throw new BadRequestException('حداقل یکی از رمز عبور یا کد تأیید باید تجدید شود.');
    }

    const credentials = this.generateCredentials(user.email ?? '');
    const data: Prisma.UserUpdateInput = {
      failedLoginAttempts: 0,
      lockedUntil: null,
      authVersion: { increment: 1 },
      sessions: { updateMany: { where: { revokedAt: null }, data: { revokedAt: new Date() } } },
    };
    if (rotatePassword) data.passwordHash = await hash(credentials.password, ARGON2);
    if (rotateTotp) {
      data.totpSecretEnc = encryptSecret(this.appSecret, credentials.totpSecret).ciphertext;
      data.totpEnabled = true;
      data.totpLastUsedCounter = null;
      data.pendingTotpSecretEnc = null;
      data.recoveryCodes = {
        deleteMany: {},
        create: credentials.recoveryCodes.map((code) => ({
          codeHash: hmacHex(this.appSecret, `rc:${code.toUpperCase()}`),
        })),
      };
    }
    await this.prisma.user.update({ where: { id }, data });

    await this.audit.record('admin.staff_credentials_rotated', {
      userId: actor.id,
      entityType: 'user',
      entityId: id,
      metadata: { password: rotatePassword, totp: rotateTotp },
    });
    await this.notifications.enqueueAndDispatch({
      templateKey: 'security.credentials_rotated',
      userId: id,
      variables: { name: displayName(user) ?? '', time: formatJalaliDateTime(new Date()) },
      entityType: 'user',
      entityId: id,
    }).catch(() => undefined);
    return {
      user: { id: user.id, email: user.email, name: displayName(user) },
      credentials: {
        ...credentials,
        password: rotatePassword ? credentials.password : '',
        totpSecret: rotateTotp ? credentials.totpSecret : '',
        otpauthUri: rotateTotp ? credentials.otpauthUri : '',
        recoveryCodes: rotateTotp ? credentials.recoveryCodes : [],
      },
    };
  }

  /* ------------------------------ helpers ------------------------------ */

  private get appSecret(): string {
    return this.config.get('APP_SECRET', { infer: true });
  }

  private generateCredentials(email: string): StaffCredentials {
    const password = base32Encode(randomBytes(18)).slice(0, 20);
    const totpSecret = base32Encode(randomBytes(20));
    const recoveryCodes = Array.from({ length: 10 }, () => generateRecoveryCode());
    return {
      email,
      password,
      totpSecret,
      otpauthUri: totpUri(totpSecret, email),
      recoveryCodes,
    };
  }

  /** ADMIN may manage STUDENT/EDITOR; SUPERADMIN may manage everyone. */
  private mayAssignRole(actorRole: Role, targetRole: Role): boolean {
    if (actorRole === Role.SUPERADMIN) return true;
    if (actorRole === Role.ADMIN) return targetRole === Role.STUDENT || targetRole === Role.EDITOR;
    return false;
  }

  /**
   * An actor may always act on their own account (role/status changes on
   * yourself are rejected separately); otherwise the role hierarchy applies.
   */
  private canManage(
    actor: { id: string; role: Role },
    target: { id: string; role: Role },
    verb: string,
  ): void {
    if (actor.id === target.id) return;
    if (!this.mayAssignRole(actor.role, target.role)) {
      throw new ForbiddenException(`اجازهٔ ${verb} این حساب را نداری.`);
    }
  }

  private async assertNotLastSuperadmin(excludingId: string): Promise<void> {
    const others = await this.prisma.user.count({
      where: { role: Role.SUPERADMIN, status: UserStatus.ACTIVE, id: { not: excludingId } },
    });
    if (others === 0) {
      throw new ConflictException('آخرین سوپرادمین فعال نمی‌تواند تغییر نقش یا مسدود شود.');
    }
  }
}
