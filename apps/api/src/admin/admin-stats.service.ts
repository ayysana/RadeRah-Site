import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { SpotplayerClient } from '../spotplayer/spotplayer.client.js';
import { Role } from '../generated/prisma/enums.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { visibleUsers } from './visible-users.js';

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
      this.prisma.user.groupBy({ by: ['role'], where: visibleUsers, _count: { _all: true } }),
      this.prisma.user.groupBy({ by: ['status'], where: visibleUsers, _count: { _all: true } }),
      this.prisma.user.count({ where: { AND: [visibleUsers], role: Role.STUDENT, createdAt: { gte: today } } }),
      this.prisma.user.count({ where: { AND: [visibleUsers], role: Role.STUDENT, createdAt: { gte: since30 } } }),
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
        where: { AND: [visibleUsers], role: Role.STUDENT, createdAt: { gte: since, lt: untilExclusive } },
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

/* ============================ Phase 13: reports ============================ */

export interface AdminReports {
  generatedAt: string;
  /** Verified revenue per Jalali-free ISO month for the last 12 months. */
  revenueMonthly: Array<{ month: string; revenue: number; orders: number; refunds: number }>;
  /** Best-selling paid courses of the last 90 days. */
  topCourses: Array<{
    courseId: string;
    title: string;
    sales: number;
    revenue: number;
  }>;
  /** Paid orders split by product kind (course / seminar / consultation). */
  salesByKind: Array<{ kind: string; count: number; revenue: number }>;
  /** New students per month for the last 12 months. */
  studentsMonthly: Array<{ month: string; students: number }>;
  seminars: { upcoming: number; registered: number; revenue: number };
  consultations: { upcoming: number; completed: number; revenue: number };
  discounts: Array<{ code: string; usedCount: number; maxUses: number; revenueImpact: number }>;
}

const MONTHS_BACK = 12;
const DAY_MS2 = 86_400_000;

/**
 * Extended business reports for the admin «گزارش‌ها» screen. All numbers are
 * computed live from real rows — verified payments, paid orders and
 * completed bookings only; no estimates.
 */

@Injectable()
export class AdminReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async reports(): Promise<AdminReports> {
    const now = new Date();
    const twelveBack = new Date(now.getTime() - (MONTHS_BACK - 1) * 30.4 * DAY_MS2);
    const since = new Date(twelveBack);
    since.setUTCDate(1);
    since.setUTCHours(0, 0, 0, 0);
    const since90 = new Date(now.getTime() - 90 * DAY_MS2);

    const [
      verifiedPayments,
      refunds,
      paidOrderItems,
      newStudents,
      upcomingSeminars,
      seminarAgg,
      bookingAgg,
      upcomingBookings,
      discounts,
    ] = await Promise.all([
      this.prisma.payment.findMany({
        where: { status: 'VERIFIED', verifiedAt: { gte: since } },
        select: { amount: true, verifiedAt: true },
      }),
      this.prisma.refund.findMany({
        where: { status: 'COMPLETED', createdAt: { gte: since } },
        select: { amount: true, createdAt: true },
      }),
      this.prisma.orderItem.findMany({
        where: {
          order: { status: 'PAID', createdAt: { gte: since90 } },
        },
        select: {
          courseId: true,
          seminarRegistrationId: true,
          consultationBookingId: true,
          unitPrice: true,
          title: true,
        },
      }),
      this.prisma.user.findMany({
        where: { AND: [visibleUsers], role: Role.STUDENT, createdAt: { gte: since } },
        select: { createdAt: true },
      }),
      this.prisma.seminar.count({
        where: { status: 'PUBLISHED', startsAt: { gte: now } },
      }),
      this.prisma.orderItem.aggregate({
        where: { seminarRegistrationId: { not: null }, order: { status: 'PAID' } },
        _sum: { unitPrice: true },
        _count: { _all: true },
      }),
      this.prisma.orderItem.aggregate({
        where: { consultationBookingId: { not: null }, order: { status: 'PAID' } },
        _sum: { unitPrice: true },
        _count: { _all: true },
      }),
      this.prisma.consultationBooking.count({
        where: { status: { in: ['CONFIRMED'] }, slot: { startsAt: { gte: now } } },
      }),
      this.prisma.discountCode.findMany({
        orderBy: { usedCount: 'desc' },
        take: 10,
        select: { id: true, code: true, usedCount: true, maxUses: true, isActive: true },
      }),
    ]);
    const discountImpact = await this.prisma.order.groupBy({
      by: ['discountCodeId'],
      where: { status: 'PAID', discountCodeId: { not: null } },
      _sum: { discount: true },
    });
    const impactByCodeId = new Map(
      discountImpact
        .filter((row) => row.discountCodeId)
        .map((row) => [row.discountCodeId as string, row._sum.discount ?? 0]),
    );

    // Monthly buckets.
    const revenueMap = new Map<string, { revenue: number; orders: number; refunds: number }>();
    const studentsMap = new Map<string, number>();
    for (let i = MONTHS_BACK - 1; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = d.toISOString().slice(0, 7);
      revenueMap.set(key, { revenue: 0, orders: 0, refunds: 0 });
      studentsMap.set(key, 0);
    }
    for (const payment of verifiedPayments) {
      const key = (payment.verifiedAt ?? now).toISOString().slice(0, 7);
      const entry = revenueMap.get(key);
      if (entry) {
        entry.revenue += payment.amount;
        entry.orders += 1;
      }
    }
    for (const refund of refunds) {
      const key = refund.createdAt.toISOString().slice(0, 7);
      const entry = revenueMap.get(key);
      if (entry) entry.refunds += refund.amount;
    }
    for (const student of newStudents) {
      const key = student.createdAt.toISOString().slice(0, 7);
      studentsMap.set(key, (studentsMap.get(key) ?? 0) + 1);
    }

    // Top courses of the last 90 days.
    const courseMap = new Map<string, { title: string; sales: number; revenue: number }>();
    const kindMap = new Map<string, { count: number; revenue: number }>();
    for (const item of paidOrderItems) {
      const kind = item.courseId
        ? 'COURSE'
        : item.seminarRegistrationId
          ? 'SEMINAR'
          : item.consultationBookingId
            ? 'CONSULTATION'
            : 'OTHER';
      const kindEntry = kindMap.get(kind) ?? { count: 0, revenue: 0 };
      kindEntry.count += 1;
      kindEntry.revenue += item.unitPrice;
      kindMap.set(kind, kindEntry);
      if (item.courseId) {
        const entry = courseMap.get(item.courseId) ?? { title: item.title, sales: 0, revenue: 0 };
        entry.sales += 1;
        entry.revenue += item.unitPrice;
        courseMap.set(item.courseId, entry);
      }
    }
    const topCourses = [...courseMap.entries()]
      .map(([courseId, value]) => ({ courseId, ...value }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const [completedBookings, confirmedRegistrations] = await Promise.all([
      this.prisma.consultationBooking.count({ where: { status: 'COMPLETED' } }),
      this.prisma.seminarRegistration.count({ where: { status: 'CONFIRMED' } }),
    ]);

    return {
      generatedAt: now.toISOString(),
      revenueMonthly: [...revenueMap.entries()].map(([month, value]) => ({ month, ...value })),
      topCourses,
      salesByKind: [...kindMap.entries()].map(([kind, value]) => ({ kind, ...value })),
      studentsMonthly: [...studentsMap.entries()].map(([month, students]) => ({ month, students })),
      seminars: {
        upcoming: upcomingSeminars,
        registered: confirmedRegistrations,
        revenue: seminarAgg._sum.unitPrice ?? 0,
      },
      consultations: {
        upcoming: upcomingBookings,
        completed: completedBookings,
        revenue: bookingAgg._sum.unitPrice ?? 0,
      },
      discounts: discounts.map((d) => ({
        code: d.code,
        usedCount: d.usedCount,
        maxUses: d.maxUses,
        revenueImpact: impactByCodeId.get(d.id) ?? 0,
      })),
    };
  }
}
