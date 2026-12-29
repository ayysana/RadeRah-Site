import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { SpotplayerClient } from '../spotplayer/spotplayer.client.js';
import { Role } from '../generated/prisma/enums.js';
import type { EnvironmentVariables } from '../config/env.validation.js';

export interface AdminOverview {
  generatedAt: string;
  users: {
    students: number;
    staff: number;
    newStudentsToday: number;
    newStudents30d: number;
    disabledAccounts: number;
  };
  courses: { total: number; byStatus: Record<string, number>; categories: number; instructors: number };
  enrollments: { total: number; active: number; byStatus: Record<string, number>; new30d: number };
  content: {
    articles: Record<string, number>;
    files: Record<string, number>;
    totalDownloads: number;
    pendingReviews: number;
  };
  payments: {
    grossVerified: number;
    refunded: number;
    netRevenue: number;
    ordersByStatus: Record<string, number>;
    paidOrders30d: number;
    revenue30d: number;
    needsRefundCount: number;
    gatewayEnabled: boolean;
  };
  video: { licensesByStatus: Record<string, number>; configured: boolean };
  /** Inbound messages & requests from the public forms. */
  support: { byStatus: Record<string, number>; newCount: number; open: number };
  series: Array<{ date: string; students: number; orders: number; revenue: number }>;
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string | null;
    entityId: string | null;
    createdAt: Date;
    user: { id: string; name: string | null; email: string | null; role: Role } | null;
  }>;
}

const DAY_MS = 86_400_000;
const SERIES_DAYS = 30;

function startOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function countBy<T extends { status: string; count: number }>(rows: T[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rows) out[row.status] = (out[row.status] ?? 0) + row.count;
  return out;
}

/**
 * Dashboard statistics computed live from the database. Every number is a
 * real aggregate — nothing here is cached, sampled or hard-coded.
 */
@Injectable()
export class AdminStatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly spotplayer: SpotplayerClient,
  ) {}

  async overview(): Promise<AdminOverview> {
    const now = new Date();
    const today = startOfDay(now);
    const since30 = new Date(today.getTime() - (SERIES_DAYS - 1) * DAY_MS);

    const [
      roleGroups,
      statusGroups,
      newStudentsToday,
      newStudents30d,
      courseStatusGroups,
      categoryCount,
      instructorCount,
      enrollmentStatusGroups,
      enrollments30d,
      articleStatusGroups,
      fileStatusGroups,
      downloadSum,
      pendingReviews,
      orderStatusGroups,
      verifiedSum,
      refundSum,
      paidOrders30d,
      revenue30d,
      needsRefundCount,
      licenseStatusGroups,
      supportStatusGroups,
      series,
      recentActivity,
    ] = await Promise.all([
      this.prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
      this.prisma.user.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.user.count({ where: { role: Role.STUDENT, createdAt: { gte: today } } }),
      this.prisma.user.count({ where: { role: Role.STUDENT, createdAt: { gte: since30 } } }),
      this.prisma.course.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.category.count(),
      this.prisma.instructor.count(),
      this.prisma.enrollment.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.enrollment.count({ where: { createdAt: { gte: since30 } } }),
      this.prisma.article.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.educationalFile.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.educationalFile.aggregate({ _sum: { downloadCount: true } }),
      this.prisma.review.count({ where: { approved: false } }),
      this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
      // Gross = every payment that was ever confirmed by a gateway
      // (still VERIFIED, or later refunded). Net subtracts completed refunds.
      this.prisma.payment.aggregate({
        where: { status: { in: ['VERIFIED', 'REFUNDED'] } },
        _sum: { amount: true },
      }),
      this.prisma.refund.aggregate({ where: { status: 'COMPLETED' }, _sum: { amount: true } }),
      this.prisma.payment.count({
        where: { status: 'VERIFIED', errorCode: null, verifiedAt: { gte: since30 } },
      }),
      this.prisma.payment.aggregate({
        where: { status: 'VERIFIED', errorCode: null, verifiedAt: { gte: since30 } },
        _sum: { amount: true },
      }),
      this.prisma.payment.count({ where: { errorCode: 'order_not_payable_needs_refund', status: 'VERIFIED' } }),
      this.prisma.spotPlayerLicense.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.supportRequest.groupBy({ by: ['status'], _count: { _all: true } }),
      this.dailySeries(since30, today),
      this.prisma.auditLog.findMany({
        take: 12,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
        },
      }),
    ]);

    const roleCounts: Record<string, number> = {};
    for (const group of roleGroups) roleCounts[group.role] = group._count._all;
    const staff = (roleCounts.EDITOR ?? 0) + (roleCounts.ADMIN ?? 0) + (roleCounts.SUPERADMIN ?? 0);
    const statusCounts: Record<string, number> = {};
    for (const group of statusGroups) statusCounts[group.status] = group._count._all;

    const enrollmentByStatus: Record<string, number> = {};
    for (const group of enrollmentStatusGroups) {
      enrollmentByStatus[group.status] = group._count._all;
    }
    const ordersByStatus: Record<string, number> = {};
    for (const group of orderStatusGroups) ordersByStatus[group.status] = group._count._all;
    const licensesByStatus: Record<string, number> = {};
    for (const group of licenseStatusGroups) licensesByStatus[group.status] = group._count._all;
    const supportByStatus = countBy(supportStatusGroups.map((g) => ({ status: g.status, count: g._count._all })));

    return {
      generatedAt: now.toISOString(),
      users: {
        students: roleCounts.STUDENT ?? 0,
        staff,
        newStudentsToday,
        newStudents30d,
        disabledAccounts: statusCounts.DISABLED ?? 0,
      },
      courses: {
        total: courseStatusGroups.reduce((sum, group) => sum + group._count._all, 0),
        byStatus: countBy(courseStatusGroups.map((g) => ({ status: g.status, count: g._count._all }))),
        categories: categoryCount,
        instructors: instructorCount,
      },
      enrollments: {
        total: enrollmentStatusGroups.reduce((sum, group) => sum + group._count._all, 0),
        active: enrollmentByStatus.ACTIVE ?? 0,
        byStatus: enrollmentByStatus,
        new30d: enrollments30d,
      },
      content: {
        articles: countBy(articleStatusGroups.map((g) => ({ status: g.status, count: g._count._all }))),
        files: countBy(fileStatusGroups.map((g) => ({ status: g.status, count: g._count._all }))),
        totalDownloads: downloadSum._sum.downloadCount ?? 0,
        pendingReviews,
      },
      payments: {
        grossVerified: verifiedSum._sum.amount ?? 0,
        refunded: refundSum._sum.amount ?? 0,
        netRevenue: (verifiedSum._sum.amount ?? 0) - (refundSum._sum.amount ?? 0),
        ordersByStatus,
        paidOrders30d,
        revenue30d: revenue30d._sum.amount ?? 0,
        needsRefundCount,
        gatewayEnabled: this.config.get('PAYMENT_ENABLED', { infer: true }) === true,
      },
      video: { licensesByStatus, configured: this.spotplayer.isConfigured() },
      support: {
        byStatus: supportByStatus,
        newCount: supportByStatus.NEW ?? 0,
        open: (supportByStatus.NEW ?? 0) + (supportByStatus.READ ?? 0),
      },
      series,
      recentActivity: recentActivity.map((entry) => ({
        id: entry.id,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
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
    };
  }

  /**
   * New students, paid orders and revenue per calendar day. Bucketing is
   * done in application code (not with SQL date casts) so the day boundary
   * is the API process's time zone regardless of the database session's
   * time zone — a mismatch between the two would otherwise shift days.
   */
  private async dailySeries(since: Date, until: Date) {
    const untilExclusive = new Date(until.getTime() + DAY_MS);
    const [students, payments] = await Promise.all([
      this.prisma.user.findMany({
        where: { role: Role.STUDENT, createdAt: { gte: since, lt: untilExclusive } },
        select: { createdAt: true },
      }),
      this.prisma.payment.findMany({
        where: {
          status: 'VERIFIED',
          errorCode: null,
          verifiedAt: { gte: since, lt: untilExclusive },
        },
        select: { amount: true, verifiedAt: true },
      }),
    ]);
    const buckets = new Map<string, { students: number; orders: number; revenue: number }>();
    const keyOf = (date: Date) => {
      const local = new Date(date);
      return `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`;
    };
    for (let day = new Date(since); day.getTime() < untilExclusive.getTime(); day = new Date(day.getTime() + DAY_MS)) {
      buckets.set(keyOf(day), { students: 0, orders: 0, revenue: 0 });
    }
    for (const student of students) {
      const bucket = buckets.get(keyOf(student.createdAt));
      if (bucket) bucket.students += 1;
    }
    for (const payment of payments) {
      const bucket = buckets.get(keyOf(payment.verifiedAt!));
      if (bucket) {
        bucket.orders += 1;
        bucket.revenue += payment.amount;
      }
    }
    return [...buckets.entries()].map(([date, value]) => ({ date, ...value }));
  }
}
