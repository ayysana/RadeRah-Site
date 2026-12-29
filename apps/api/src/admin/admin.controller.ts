import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, type CurrentUser as CurrentUserType } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/security/roles.decorator.js';
import { RolesGuard } from '../common/security/roles.guard.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { Role } from '../generated/prisma/enums.js';
import { AdminReportsService, AdminStatsService } from './admin-stats.service.js';
import { AdminUsersService } from './admin-users.service.js';
import {
  CreateStaffDto,
  QueryAuditLogsDto,
  QueryUsersDto,
  RotateStaffCredentialsDto,
  UpdateStaffDto,
  UpdateUserDto,
} from './dto/admin.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { paginate, pageOptions } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';

/**
 * Administration: dashboard statistics, student management and staff /
 * role management. Every route requires an authenticated staff session
 * (SessionGuard) and at least the ADMIN role (RolesGuard); finer rules
 * (who may manage whom) live in AdminUsersService and run server-side.
 */
@Controller({ path: 'admin', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.ADMIN)
export class AdminController {
  constructor(
    private readonly stats: AdminStatsService,
    private readonly reports: AdminReportsService,
    private readonly users: AdminUsersService,
    private readonly prisma: PrismaService,
  ) {}

  /* ------------------------------ overview ------------------------------ */

  @Get('stats')
  overview() {
    return this.stats.overview();
  }

  /** Phase 13: extended business reports (revenue, sales, growth, bookings). */
  @Get('reports')
  businessReports() {
    return this.reports.reports();
  }

  /* ------------------------------ students ------------------------------ */

  @Get('users')
  listUsers(@Query() query: QueryUsersDto) {
    return this.users.listUsers(query);
  }

  @Get('users/:id')
  getUser(@Param('id') id: string) {
    return this.users.getUser(id);
  }

  @Patch('users/:id')
  updateUser(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return this.users.updateUser(id, dto, actor);
  }

  @Post('users/:id/revoke-sessions')
  @HttpCode(200)
  revokeSessions(@Param('id') id: string, @CurrentUser() actor: CurrentUserType) {
    return this.users.revokeSessions(id, actor);
  }

  /* -------------------------------- staff -------------------------------- */

  @Get('staff')
  listStaff(@Query() query: QueryUsersDto) {
    return this.users.listStaff(query);
  }

  @Post('staff')
  createStaff(@Body() dto: CreateStaffDto, @CurrentUser() actor: CurrentUserType) {
    return this.users.createStaff(dto, actor);
  }

  @Patch('staff/:id')
  updateStaff(
    @Param('id') id: string,
    @Body() dto: UpdateStaffDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return this.users.updateStaff(id, dto, actor);
  }

  @Post('staff/:id/rotate-credentials')
  @HttpCode(200)
  rotateCredentials(
    @Param('id') id: string,
    @Body() dto: RotateStaffCredentialsDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return this.users.rotateStaffCredentials(id, dto, actor);
  }

  /* ------------------------------ audit logs ------------------------------ */

  @Get('audit-logs')
  async auditLogs(@Query() query: QueryAuditLogsDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.AuditLogWhereInput = {};
    if (query.action?.trim()) {
      const action = query.action.trim();
      where.action = action.endsWith('.') ? { startsWith: action } : action;
    }
    if (query.entityType) where.entityType = query.entityType;
    if (query.entityId) where.entityId = query.entityId;
    if (query.userId) where.userId = query.userId;
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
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
          user: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
        },
      }),
    ]);
    return paginate(
      items.map((entry) => ({
        id: entry.id,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        ipAddress: entry.ipAddress,
        userAgent: entry.userAgent,
        metadata: entry.metadata,
        createdAt: entry.createdAt,
        user: entry.user
          ? {
              id: entry.user.id,
              name: [entry.user.firstName, entry.user.lastName].filter(Boolean).join(' ') || null,
              email: entry.user.email,
              role: entry.user.role,
            }
          : null,
      })),
      total,
      options,
    );
  }

  /** Distinct action names present in the log — drives the admin filter UI. */
  @Get('audit-logs/actions')
  async auditActions() {
    const rows = await this.prisma.auditLog.findMany({
      distinct: ['action'],
      select: { action: true },
      orderBy: { action: 'asc' },
    });
    return { actions: rows.map((row) => row.action) };
  }
}

