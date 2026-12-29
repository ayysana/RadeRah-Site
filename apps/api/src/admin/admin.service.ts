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
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  encryptSecret,
  generateRecoveryCode,
  generateTotpSecret,
  hmacHex,
  totpUri,
} from '../common/crypto.js';
import {
  ContentStatus,
  EnrollmentStatus,
  OrderStatus,
  Role,
  SpotPlayerLicenseStatus,
  UserStatus,
} from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type {
  CreateStaffDto,
  QueryAuditLogsDto,
  QueryUsersDto,
  UpdateSettingDto,
  UpdateStaffDto,
  UpdateUserDto,
} from './dto/admin.dto.js';

export interface AdminActor {
  id: string;
  role: Role | 'STUDENT' | 'EDITOR' | 'ADMIN' | 'SUPERADMIN';
  status: string;
}

export interface SettingEntry {
  key: string;
  value: Prisma.JsonValue;
  description: string | null;
  isDefault: boolean;
  updatedAt: Date | null;
  updatedBy: { id: string; name: string | null } | null;
}

const STAFF_ROLES: Role[] = [Role.EDITOR, Role.ADMIN, Role.SUPERADMIN];

const DEFAULT_SETTINGS: Array<{ key: string; value: unknown; description: string }> = [
  { key: 'site.title', value: 'رَدِ راه', description: 'عنوان سایت' },
  { key: 'site.tagline', value: 'مسیرت رو پیدا کن', description: 'شعار سایت' },
  { key: 'site.announcement', value: '', description: 'اطلاعیهٔ بالای سایت (خالی = غیرفعال)' },
  { key: 'support.phone', value: '۰۲۱-۹۱۰۸۸۴۵۰', description: 'تلفن پشتیبانی' },
  { key: 'support.email', value: 'hello@raderah.ir', description: 'ایمیل پشتیبانی' },
];

function parseDate(value: string | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function fullName(firstName: string | null, lastName: string | null): string | null {
  const name = [firstName, lastName].filter(Boolean).join(' ').trim();
  return name || null;
}

function generatePassword(): string {
  // 20 URL-safe characters ≈ 120 bits of entropy.
  return randomBytes(15).toString('base64url');
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /* ============================== overview ============================== */

  async stats() {
    const [
      usersTotal,
      usersByRole,
      usersDisabled,
      coursesTotal,
      coursesByStatus,
      enrollmentsTotal,
      enrollmentsActive,
      paidAgg,
      ordersPending,
      articlesTotal,
      articlesPublished,
      filesTotal,
      filesPublished,
      licensesTotal,
      licensesActive,
      recentOrders,
      recentUsers,
      recentAudit,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
      this.prisma.user.count({ where: { status: UserStatus.DISABLED } }),
      this.prisma.course.count(),
      this.prisma.course.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.enrollment.count(),
      this.prisma.enrollment.count({ where: { status: EnrollmentStatus.ACTIVE } }),
      this.prisma.order.aggregate({
        where: { status: OrderStatus.PAID },
        _sum: { total: true },
        _count: { _all: true },
      }),
      this.prisma.order.count({ where: { status: OrderStatus.PENDING } }),
      this.prisma.article.count(),
      this.prisma.article.count({ where: { status: ContentStatus.PUBLISHED } }),
      this.prisma.educationalFile.count(),
      this.prisma.educationalFile.count({ where: { status: ContentStatus.PUBLISHED } }),
      this.prisma.spotPlayerLicense.count(),
      this.prisma.spotPlayerLicense.count({
        where: { status: SpotPlayerLicenseStatus.ACTIVE },
      }),
      this.prisma.order.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          user: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } },
          items: { select: { title: true } },
        },
      }),
      this.prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          email: true,
          role: true,
          status: true,
          createdAt: true,
        },
      }),
      this.prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        },
      }),
    ]);

    const roleCounts: Record<string, number> = {};
    for (const group of usersByRole) roleCounts[group.role] = group._count._all;
    const courseCounts: Record<string, number> = {};
    for (const group of coursesByStatus) courseCounts[group.status] = group._count._all;

    return {
      users: {
        total: usersTotal,
        disabled: usersDisabled,
        byRole: {
          STUDENT: roleCounts.STUDENT ?? 0,
          EDITOR: roleCounts.EDITOR ?? 0,
          ADMIN: roleCounts.ADMIN ?? 0,
          SUPERADMIN: roleCounts.SUPERADMIN ?? 0,
        },
      },
      courses: {
        total: coursesTotal,
        published: courseCounts.PUBLISHED ?? 0,
        draft: courseCounts.DRAFT ?? 0,
        archived: courseCounts.ARCHIVED ?? 0,
      },
      enrollments: { total: enrollmentsTotal, active: enrollmentsActive },
      orders: {
        paidCount: paidAgg._count._all,
        revenue: paidAgg._sum.total ?? 0,
        pending: ordersPending,
      },
      articles: { total: articlesTotal, published: articlesPublished },
      files: { total: filesTotal, published: filesPublished },
      licenses: { total: licensesTotal, active: licensesActive },
      recent: {
        orders: recentOrders.map((order) => ({
          id: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          total: order.total,
          createdAt: order.createdAt,
          user: order.user,
          items: order.items.map((item) => item.title),
        })),
        users: recentUsers.map((user) => ({
          ...user,
          name: fullName(user.firstName, user.lastName),
        })),
        audit: recentAudit.map((log) => this.serializeAudit(log)),
      },
    };
  }

  /* ============================== students / users ============================== */

  async listUsers(query: QueryUsersDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.UserWhereInput = {};
    if (query.role && Object.values(Role).includes(query.role as Role)) {
      where.role = query.role as Role;
    }
    if (query.status && Object.values(UserStatus).includes(query.status as UserStatus)) {
      where.status = query.status as UserStatus;
    }
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
      ];
    }
    const [total, items] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
        include: { _count: { select: { enrollments: true, orders: true } } },
      }),
    ]);
    return paginate(items.map((user) => this.serializeUser(user)), total, options);
  }

  async getUser(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            enrollments: true,
            orders: true,
            spotplayerLicenses: true,
            sessions: true,
          },
        },
        enrollments: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          include: { course: { select: { id: true, title: true, slug: true, price: true } } },
        },
        orders: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          include: { items: { select: { title: true, unitPrice: true } } },
        },
      },
    });
    if (!user) throw new NotFoundException('کاربر یافت نشد.');
    return {
      ...this.serializeUser(user),
      enrollments: user.enrollments.map((enrollment) => ({
        id: enrollment.id,
        courseId: enrollment.courseId,
        status: enrollment.status,
        source: enrollment.source,
        expiresAt: enrollment.expiresAt,
        createdAt: enrollment.createdAt,
        course: enrollment.course,
      })),
      orders: user.orders.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        total: order.total,
        createdAt: order.createdAt,
        items: order.items,
      })),
    };
  }

  async updateUser(id: string, dto: UpdateUserDto, actor: AdminActor) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('کاربر یافت نشد.');

    const roleChanged = dto.role !== undefined && dto.role !== target.role;
    const statusChanged = dto.status !== undefined && dto.status !== target.status;

    if (roleChanged) {
      if (actor.role !== Role.SUPERADMIN) {
        throw new ForbiddenException('فقط مدیر ارشد می‌تواند نقش کاربران را تغییر دهد.');
      }
      if (actor.id === id) {
        throw new BadRequestException('نمی‌توانی نقش خودت را تغییر دهی.');
      }
      if (target.role === Role.SUPERADMIN && dto.role !== Role.SUPERADMIN) {
        await this.assertAnotherSuperadmin(id);
      }
    }
    if (statusChanged && dto.status === UserStatus.DISABLED) {
      if (actor.id === id) {
        throw new BadRequestException('نمی‌توانی حساب خودت را غیرفعال کنی.');
      }
      if (target.role === Role.SUPERADMIN) {
        await this.assertAnotherSuperadmin(id);
      }
    }

    if (dto.email !== undefined && dto.email !== target.email) {
      const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
      if (existing) throw new ConflictException('این ایمیل قبلاً ثبت شده است.');
    }
    if (dto.phone !== undefined && dto.phone !== target.phone) {
      const existing = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
      if (existing) throw new ConflictException('این شمارهٔ موبایل قبلاً ثبت شده است.');
    }

    const revokeSessions =
      roleChanged || (statusChanged && dto.status === UserStatus.DISABLED);

    const data: Prisma.UserUpdateInput = {
      ...(dto.firstName !== undefined ? { firstName: dto.firstName.trim() || null } : {}),
      ...(dto.lastName !== undefined ? { lastName: dto.lastName.trim() || null } : {}),
      ...(dto.email !== undefined ? { email: dto.email.trim().toLowerCase() || null } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
      ...(dto.role !== undefined ? { role: dto.role } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(revokeSessions ? { authVersion: { increment: 1 } } : {}),
    };

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({ where: { id }, data });
      if (revokeSessions) {
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      return user;
    });

    await this.audit.record('admin.user_updated', {
      userId: actor.id,
      entityType: 'user',
      entityId: id,
      metadata: {
        roleChanged,
        statusChanged,
        fields: Object.keys(dto),
      },
    });
    return this.serializeUser(updated);
  }

  async revokeUserSessions(id: string, actor: AdminActor) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('کاربر یافت نشد.');
    await this.prisma.$transaction([
      this.prisma.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.user.update({
        where: { id },
        data: { authVersion: { increment: 1 } },
      }),
    ]);
    await this.audit.record('admin.user_sessions_revoked', {
      userId: actor.id,
      entityType: 'user',
      entityId: id,
    });
    return { ok: true };
  }

  /* ============================== staff ============================== */

  async listStaff(query: QueryUsersDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.UserWhereInput = { role: { in: STAFF_ROLES } };
    if (query.role && STAFF_ROLES.includes(query.role as Role)) {
      where.role = query.role as Role;
    }
    if (query.status && Object.values(UserStatus).includes(query.status as UserStatus)) {
      where.status = query.status as UserStatus;
    }
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }
    const [total, items] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
      }),
    ]);
    return paginate(items.map((user) => this.serializeUser(user)), total, options);
  }

  async createStaff(dto: CreateStaffDto, actor: AdminActor) {
    if (dto.role === Role.STUDENT) {
      throw new BadRequestException('نقش کارمند نمی‌تواند دانش‌آموز باشد.');
    }
    if (
      (dto.role === Role.ADMIN || dto.role === Role.SUPERADMIN) &&
      actor.role !== Role.SUPERADMIN
    ) {
      throw new ForbiddenException('فقط مدیر ارشد می‌تواند مدیر ایجاد کند.');
    }
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('این ایمیل قبلاً ثبت شده است.');

    const appSecret = this.config.get('APP_SECRET', { infer: true });
    const password = generatePassword();
    const secret = generateTotpSecret();
    const recoveryCodes = Array.from({ length: 10 }, () => generateRecoveryCode());
    const passwordHash = await hash(password, {
      algorithm: 2,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          firstName: dto.firstName?.trim() || null,
          lastName: dto.lastName?.trim() || null,
          role: dto.role,
          passwordHash,
          totpSecretEnc: encryptSecret(appSecret, secret).ciphertext,
          totpEnabled: true,
        },
      });
      await tx.recoveryCode.createMany({
        data: recoveryCodes.map((code) => ({
          userId: created.id,
          codeHash: hmacHex(appSecret, `rc:${code.toUpperCase()}`),
        })),
      });
      return created;
    });

    await this.audit.record('admin.staff_created', {
      userId: actor.id,
      entityType: 'user',
      entityId: user.id,
      metadata: { role: dto.role },
    });
    await this.notifications.welcomeStaff(user.id, email);

    // Credentials are returned exactly once — they are never stored in
    // plaintext and cannot be retrieved again.
    return {
      user: this.serializeUser(user),
      credentials: {
        email,
        password,
        totpSecret: secret,
        otpUri: totpUri(secret, email),
        recoveryCodes,
      },
    };
  }

  async updateStaff(id: string, dto: UpdateStaffDto, actor: AdminActor) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('کارمند یافت نشد.');
    if (target.role === Role.STUDENT) {
      throw new BadRequestException('این کاربر دانش‌آموز است، نه کارمند.');
    }
    if (dto.role !== undefined && dto.role === Role.STUDENT) {
      throw new BadRequestException('نقش کارمند نمی‌تواند دانش‌آموز باشد.');
    }

    const roleChanged = dto.role !== undefined && dto.role !== target.role;
    const statusChanged = dto.status !== undefined && dto.status !== target.status;

    if (roleChanged) {
      if (actor.role !== Role.SUPERADMIN) {
        throw new ForbiddenException('فقط مدیر ارشد می‌تواند نقش کارکنان را تغییر دهد.');
      }
      if (actor.id === id) {
        throw new BadRequestException('نمی‌توانی نقش خودت را تغییر دهی.');
      }
      if (target.role === Role.SUPERADMIN && dto.role !== Role.SUPERADMIN) {
        await this.assertAnotherSuperadmin(id);
      }
    }
    if (statusChanged && dto.status === UserStatus.DISABLED) {
      if (actor.id === id) {
        throw new BadRequestException('نمی‌توانی حساب خودت را غیرفعال کنی.');
      }
      if (target.role === Role.SUPERADMIN) {
        await this.assertAnotherSuperadmin(id);
      }
    }

    const revokeSessions =
      roleChanged || (statusChanged && dto.status === UserStatus.DISABLED);

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: {
          ...(dto.role !== undefined ? { role: dto.role } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.firstName !== undefined ? { firstName: dto.firstName.trim() || null } : {}),
          ...(dto.lastName !== undefined ? { lastName: dto.lastName.trim() || null } : {}),
          ...(revokeSessions ? { authVersion: { increment: 1 } } : {}),
        },
      });
      if (revokeSessions) {
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      return user;
    });

    await this.audit.record('admin.staff_updated', {
      userId: actor.id,
      entityType: 'user',
      entityId: id,
      metadata: { roleChanged, statusChanged },
    });
    return this.serializeUser(updated);
  }

  async deleteStaff(id: string, actor: AdminActor) {
    if (actor.role !== Role.SUPERADMIN) {
      throw new ForbiddenException('فقط مدیر ارشد می‌تواند کارمند را حذف کند.');
    }
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('کارمند یافت نشد.');
    if (target.role === Role.STUDENT) {
      throw new BadRequestException('این کاربر دانش‌آموز است، نه کارمند.');
    }
    if (actor.id === id) {
      throw new BadRequestException('نمی‌توانی حساب خودت را حذف کنی.');
    }
    if (target.role === Role.SUPERADMIN) {
      await this.assertAnotherSuperadmin(id);
    }
    await this.prisma.user.delete({ where: { id } });
    await this.audit.record('admin.staff_deleted', {
      userId: actor.id,
      entityType: 'user',
      entityId: id,
      metadata: { role: target.role },
    });
    return { ok: true };
  }

  /* ============================== audit logs ============================== */

  async listAuditLogs(query: QueryAuditLogsDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.AuditLogWhereInput = {};
    if (query.action?.trim()) {
      where.action = { contains: query.action.trim(), mode: 'insensitive' };
    }
    if (query.userId) where.userId = query.userId;
    const from = parseDate(query.from);
    const to = parseDate(query.to);
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: from } : {}),
        ...(to ? { lte: to } : {}),
      };
    }
    const [total, items] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
        include: {
          user: { select: { id: true, firstName: true, lastName: true, phone: true, email: true, role: true } },
        },
      }),
    ]);
    return paginate(items.map((log) => this.serializeAudit(log)), total, options);
  }

  /* ============================== settings ============================== */

  async listSettings() {
    const rows = await this.prisma.systemSetting.findMany({
      orderBy: { key: 'asc' },
      include: { updatedBy: { select: { id: true, firstName: true, lastName: true } } },
    });
    const byKey = new Map(rows.map((row) => [row.key, row]));
    const result: SettingEntry[] = DEFAULT_SETTINGS.map((def) => {
      const row = byKey.get(def.key);
      return {
        key: def.key,
        value: row ? row.value : (def.value as Prisma.JsonValue),
        description: row?.description ?? def.description,
        isDefault: !row,
        updatedAt: row?.updatedAt ?? null,
        updatedBy: row?.updatedBy
          ? { id: row.updatedBy.id, name: fullName(row.updatedBy.firstName, row.updatedBy.lastName) }
          : null,
      };
    });
    for (const row of rows) {
      if (DEFAULT_SETTINGS.some((def) => def.key === row.key)) continue;
      result.push({
        key: row.key,
        value: row.value,
        description: row.description,
        isDefault: false,
        updatedAt: row.updatedAt,
        updatedBy: row.updatedBy
          ? { id: row.updatedBy.id, name: fullName(row.updatedBy.firstName, row.updatedBy.lastName) }
          : null,
      });
    }
    return result.sort((a, b) => a.key.localeCompare(b.key));
  }

  async upsertSetting(key: string, dto: UpdateSettingDto, actor: AdminActor) {
    if (!/^[a-zA-Z][a-zA-Z0-9_.-]{1,60}$/.test(key)) {
      throw new BadRequestException('کلید تنظیمات نامعتبر است.');
    }
    if (dto.value === undefined) {
      throw new BadRequestException('مقدار تنظیمات الزامی است.');
    }
    if (JSON.stringify(dto.value).length > 20_000) {
      throw new BadRequestException('مقدار تنظیمات بیش از حد بزرگ است.');
    }
    const setting = await this.prisma.systemSetting.upsert({
      where: { key },
      create: {
        key,
        value: dto.value as Prisma.InputJsonValue,
        description: dto.description ?? null,
        updatedById: actor.id,
      },
      update: {
        value: dto.value as Prisma.InputJsonValue,
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        updatedById: actor.id,
      },
    });
    await this.audit.record('admin.setting_updated', {
      userId: actor.id,
      entityType: 'setting',
      entityId: key,
    });
    return {
      key: setting.key,
      value: setting.value,
      description: setting.description,
      updatedAt: setting.updatedAt,
    };
  }

  async deleteSetting(key: string, actor: AdminActor) {
    await this.prisma.systemSetting.deleteMany({ where: { key } });
    await this.audit.record('admin.setting_deleted', {
      userId: actor.id,
      entityType: 'setting',
      entityId: key,
    });
    return { ok: true };
  }

  /* ============================== helpers ============================== */

  private async assertAnotherSuperadmin(excludeId: string): Promise<void> {
    const count = await this.prisma.user.count({
      where: {
        role: Role.SUPERADMIN,
        status: UserStatus.ACTIVE,
        id: { not: excludeId },
      },
    });
    if (count === 0) {
      throw new BadRequestException('حداقل یک مدیر ارشد فعال باید باقی بماند.');
    }
  }

  private serializeUser(user: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
    email: string | null;
    role: Role;
    status: UserStatus;
    totpEnabled: boolean;
    createdAt: Date;
    lastLoginAt: Date | null;
    _count?: { enrollments: number; orders: number } | { enrollments: number; orders: number; spotplayerLicenses: number; sessions: number };
  }) {
    return {
      id: user.id,
      name: fullName(user.firstName, user.lastName),
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      email: user.email,
      role: user.role,
      status: user.status,
      totpEnabled: user.totpEnabled,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
      ...(user._count ? { counts: user._count } : {}),
    };
  }

  private serializeAudit(log: {
    id: string;
    action: string;
    entityType: string | null;
    entityId: string | null;
    ipAddress: string | null;
    userAgent: string | null;
    metadata: Prisma.JsonValue | null;
    createdAt: Date;
    user: {
      id: string;
      firstName: string | null;
      lastName: string | null;
      phone: string | null;
      email: string | null;
      role?: Role;
    } | null;
  }) {
    return {
      id: log.id,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      ipAddress: log.ipAddress,
      userAgent: log.userAgent,
      metadata: log.metadata,
      createdAt: log.createdAt,
      user: log.user
        ? {
            id: log.user.id,
            name: fullName(log.user.firstName, log.user.lastName),
            phone: log.user.phone,
            email: log.user.email,
            ...(log.user.role ? { role: log.user.role } : {}),
          }
        : null,
    };
  }
}
