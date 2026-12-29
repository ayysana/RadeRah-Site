import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { paginate, pageOptions } from '../common/pagination.js';
import {
  CourseStatus,
  EnrollmentStatus,
  SpotPlayerLicenseStatus,
} from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import { toPublicField } from '../catalog/catalog.service.js';
import { SpotplayerService } from '../spotplayer/spotplayer.service.js';
import { AdminSettingsService } from '../admin/admin-settings.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import { formatJalaliDate, faDigits } from '../common/jalali.js';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type {
  AdminCreateEnrollmentDto,
  AdminUpdateEnrollmentDto,
  QueryEnrollmentsDto,
  UpdateProgressDto,
} from './dto/enrollment.dto.js';

@Injectable()
export class EnrollmentsService {
  private readonly logger = new Logger(EnrollmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly spotplayer: SpotplayerService,
    private readonly settings: AdminSettingsService,
    private readonly notifications: NotificationService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /** Default enrollment validity from system settings (null = no expiry). */
  private async defaultExpiry(): Promise<Date | null> {
    const days = await this.settings.get<number>('enrollment.defaultExpiryDays');
    return days > 0 ? new Date(Date.now() + days * 86_400_000) : null;
  }

  /**
   * Self-enrollment for free courses. Paid courses require an order and a
   * verified payment (Phase 5) — this endpoint refuses to grant access
   * without payment.
   */
  async enrollFree(userId: string, courseId: string) {
    const course = await this.prisma.course.findFirst({
      where: {
        OR: [{ id: courseId }, { slug: courseId }],
        status: CourseStatus.PUBLISHED,
      },
      select: { id: true, title: true, price: true },
    });
    if (!course) throw new NotFoundException('Course not found.');
    if (course.price > 0) {
      throw new BadRequestException(
        'این دوره پرداختی است؛ برای ثبت‌نام باید سفارش ایجاد و پرداخت را تکمیل کنی.',
      );
    }
    if (!(await this.settings.get<boolean>('enrollment.allowFreeSelfEnrollment'))) {
      throw new ForbiddenException(
        'ثبت‌نام خودکار در دوره‌های رایگان فعلاً غیرفعال است؛ با پشتیبانی تماس بگیر.',
      );
    }
    const existing = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId: course.id } },
    });
    if (existing && existing.status === EnrollmentStatus.ACTIVE) {
      return this.serializeEnrollment(existing);
    }
    const enrollment = existing
      ? await this.prisma.enrollment.update({
          where: { id: existing.id },
          data: { status: EnrollmentStatus.ACTIVE, source: 'FREE' },
        })
      : await this.prisma.enrollment.create({
          data: {
            userId,
            courseId: course.id,
            status: EnrollmentStatus.ACTIVE,
            source: 'FREE',
            expiresAt: await this.defaultExpiry(),
          },
        });
    await this.audit.record('enrollment.created_free', {
      userId,
      entityType: 'enrollment',
      entityId: enrollment.id,
      metadata: { courseId: course.id },
    });
    await this.notifyEnrollment({
      userId,
      courseId: course.id,
      courseTitle: course.title,
      enrollmentId: enrollment.id,
      expiresAt: enrollment.expiresAt,
    });
    return this.serializeEnrollment(enrollment);
  }

  async listMine(userId: string) {
    const enrollments = await this.prisma.enrollment.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: {
        course: {
          include: {
            category: { select: { id: true, slug: true, name: true } },
            instructor: { select: { id: true, name: true } },
            _count: { select: { lessons: true } },
          },
        },
      },
    });
    const lessonIds = await this.prisma.lesson.findMany({
      where: { courseId: { in: enrollments.map((e) => e.courseId) } },
      select: { id: true, courseId: true },
    });
    const progress = await this.prisma.lessonProgress.findMany({
      where: { userId, completed: true },
      select: { lessonId: true },
    });
    const completed = new Set(progress.map((entry) => entry.lessonId));
    const lessonsByCourse = new Map<string, string[]>();
    for (const lesson of lessonIds) {
      const list = lessonsByCourse.get(lesson.courseId) ?? [];
      list.push(lesson.id);
      lessonsByCourse.set(lesson.courseId, list);
    }

    return enrollments.map((enrollment) => {
      const all = lessonsByCourse.get(enrollment.courseId) ?? [];
      const done = all.filter((id) => completed.has(id)).length;
      return {
        ...this.serializeEnrollment(enrollment),
        course: {
          id: enrollment.course.id,
          slug: enrollment.course.slug,
          title: enrollment.course.title,
          field: toPublicField(enrollment.course.field),
          teacherName:
            enrollment.course.teacherName ??
            enrollment.course.instructor?.name ??
            'تیم آموزشی رَدِ راه',
          coverImageUrl: enrollment.course.coverImageUrl,
          durationHours: enrollment.course.durationHours,
          lessonCount: enrollment.course._count.lessons,
        },
        progress: {
          completed: done,
          total: all.length,
          percent: all.length ? Math.round((done / all.length) * 100) : 0,
        },
      };
    });
  }

  async getMine(userId: string, courseSlugOrId: string) {
    const course = await this.prisma.course.findFirst({
      where: { OR: [{ id: courseSlugOrId }, { slug: courseSlugOrId }] },
      select: {
        id: true,
        slug: true,
        title: true,
        field: true,
        teacherName: true,
        coverImageUrl: true,
        durationHours: true,
        instructor: { select: { name: true } },
      },
    });
    if (!course) throw new NotFoundException('Course not found.');
    const enrollment = await this.requireActiveEnrollment(userId, course.id);
    const sections = await this.prisma.courseSection.findMany({
      where: { courseId: course.id },
      orderBy: { order: 'asc' },
      include: { lessons: { orderBy: { order: 'asc' } } },
    });
    const progress = await this.prisma.lessonProgress.findMany({
      where: { userId, enrollmentId: enrollment.id },
    });
    const progressByLesson = new Map(
      progress.map((entry) => [entry.lessonId, entry]),
    );
    const allLessons = sections.flatMap((section) => section.lessons);
    const done = allLessons.filter(
      (lesson) => progressByLesson.get(lesson.id)?.completed,
    ).length;

    return {
      course: {
        id: course.id,
        slug: course.slug,
        title: course.title,
        field: toPublicField(course.field),
        teacherName:
          course.teacherName ?? course.instructor?.name ?? 'تیم آموزشی رَدِ راه',
        coverImageUrl: course.coverImageUrl,
        durationHours: course.durationHours,
      },
      enrollment: this.serializeEnrollment(enrollment),
      progress: {
        completed: done,
        total: allLessons.length,
        percent: allLessons.length
          ? Math.round((done / allLessons.length) * 100)
          : 0,
      },
      sections: sections.map((section) => ({
        id: section.id,
        title: section.title,
        description: section.description,
        order: section.order,
        lessons: section.lessons.map((lesson) => ({
          id: lesson.id,
          title: lesson.title,
          description: lesson.description,
          order: lesson.order,
          durationMinutes: lesson.durationMinutes,
          isFreePreview: lesson.isFreePreview,
          completed: progressByLesson.get(lesson.id)?.completed ?? false,
          watchedSeconds: progressByLesson.get(lesson.id)?.watchedSeconds ?? 0,
        })),
      })),
    };
  }

  async updateProgress(
    userId: string,
    courseSlugOrId: string,
    dto: UpdateProgressDto,
  ) {
    const course = await this.prisma.course.findFirst({
      where: { OR: [{ id: courseSlugOrId }, { slug: courseSlugOrId }] },
      select: { id: true },
    });
    if (!course) throw new NotFoundException('Course not found.');
    const enrollment = await this.requireActiveEnrollment(userId, course.id);
    const lesson = await this.prisma.lesson.findFirst({
      where: { id: dto.lessonId, courseId: course.id },
      select: { id: true, durationMinutes: true },
    });
    if (!lesson) throw new NotFoundException('Lesson not found in this course.');

    const maxSeconds = Math.max(lesson.durationMinutes * 60, 3600);
    const watchedSeconds =
      dto.watchedSeconds !== undefined
        ? Math.min(dto.watchedSeconds, maxSeconds)
        : undefined;
    const completedAt =
      dto.completed === true
        ? new Date()
        : dto.completed === false
          ? null
          : undefined;

    const progress = await this.prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId, lessonId: lesson.id } },
      create: {
        userId,
        lessonId: lesson.id,
        enrollmentId: enrollment.id,
        completed: dto.completed ?? false,
        watchedSeconds: watchedSeconds ?? 0,
        completedAt: completedAt ?? null,
      },
      update: {
        ...(dto.completed !== undefined ? { completed: dto.completed } : {}),
        ...(watchedSeconds !== undefined ? { watchedSeconds } : {}),
        ...(completedAt !== undefined ? { completedAt } : {}),
      },
    });

    return {
      id: progress.id,
      lessonId: progress.lessonId,
      completed: progress.completed,
      watchedSeconds: progress.watchedSeconds,
      completedAt: progress.completedAt,
    };
  }

  /* ============================== admin ============================== */

  async listAdmin(query: QueryEnrollmentsDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.EnrollmentWhereInput = {};
    if (
      query.status &&
      Object.values(EnrollmentStatus).includes(query.status as EnrollmentStatus)
    ) {
      where.status = query.status as EnrollmentStatus;
    }
    if (query.courseId) where.courseId = query.courseId;
    if (query.userId) where.userId = query.userId;

    const [total, items] = await Promise.all([
      this.prisma.enrollment.count({ where }),
      this.prisma.enrollment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
        include: {
          user: {
            select: { id: true, firstName: true, lastName: true, phone: true, email: true },
          },
          course: { select: { id: true, title: true, slug: true, price: true } },
        },
      }),
    ]);
    return paginate(
      items.map((item) => ({
        ...this.serializeEnrollment(item),
        user: item.user,
        course: item.course,
      })),
      total,
      options,
    );
  }

  async adminCreate(dto: AdminCreateEnrollmentDto, actorId: string) {
    const [user, course] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: dto.userId } }),
      this.prisma.course.findUnique({ where: { id: dto.courseId } }),
    ]);
    if (!user) throw new NotFoundException('User not found.');
    if (!course) throw new NotFoundException('Course not found.');
    const existing = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: dto.userId, courseId: dto.courseId } },
    });
    if (existing) {
      throw new ConflictException('This student is already enrolled in the course.');
    }
    const enrollment = await this.prisma.enrollment.create({
      data: {
        userId: dto.userId,
        courseId: dto.courseId,
        status: dto.status ?? EnrollmentStatus.ACTIVE,
        source: dto.source ?? 'ADMIN',
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : await this.defaultExpiry(),
      },
    });
    await this.audit.record('enrollment.admin_created', {
      userId: actorId,
      entityType: 'enrollment',
      entityId: enrollment.id,
      metadata: { studentId: dto.userId, courseId: dto.courseId },
    });
    if (enrollment.status === EnrollmentStatus.ACTIVE) {
      await this.notifyEnrollment({
        userId: dto.userId,
        courseId: dto.courseId,
        courseTitle: course.title,
        enrollmentId: enrollment.id,
        expiresAt: enrollment.expiresAt,
      });
    }
    return this.serializeEnrollment(enrollment);
  }

  async adminUpdate(id: string, dto: AdminUpdateEnrollmentDto, actorId: string) {
    const existing = await this.prisma.enrollment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Enrollment not found.');
    const enrollment = await this.prisma.enrollment.update({
      where: { id },
      data: {
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.expiresAt !== undefined
          ? { expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null }
          : {}),
      },
    });
    // Removing access also ends the student's video license, so an
    // already-issued SpotPlayer key stops working in the native apps.
    if (enrollment.status !== EnrollmentStatus.ACTIVE) {
      await this.revokeVideoLicenses(enrollment.userId, enrollment.courseId);
    }
    await this.audit.record('enrollment.admin_updated', {
      userId: actorId,
      entityType: 'enrollment',
      entityId: id,
      metadata: { status: enrollment.status },
    });
    return this.serializeEnrollment(enrollment);
  }

  async adminDelete(id: string, actorId: string) {
    const existing = await this.prisma.enrollment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Enrollment not found.');
    await this.prisma.enrollment.delete({ where: { id } });
    await this.revokeVideoLicenses(existing.userId, existing.courseId);
    await this.audit.record('enrollment.admin_deleted', {
      userId: actorId,
      entityType: 'enrollment',
      entityId: id,
    });
    return { ok: true };
  }

  /* ============================== helpers ============================== */

  /**
   * Enrollment confirmation (SMS) and course-access instructions (e-mail).
   * Failures are logged, never surfaced to the student: the enrollment
   * itself is already persisted.
   */
  private async notifyEnrollment(input: {
    userId: string;
    courseId: string;
    courseTitle: string;
    enrollmentId: string;
    expiresAt: Date | null;
  }): Promise<void> {
    const expiry = input.expiresAt
      ? ` اعتبار این ثبت‌نام تا ${formatJalaliDate(input.expiresAt)} است.`
      : '';
    try {
      await this.notifications.enqueueAndDispatch({
        templateKey: 'enrollment.confirmed',
        userId: input.userId,
        variables: { courseTitle: input.courseTitle, expiry },
        entityType: 'enrollment',
        entityId: input.enrollmentId,
      });
      await this.notifications.enqueueAndDispatch({
        templateKey: 'course.access',
        userId: input.userId,
        variables: {
          courseTitle: input.courseTitle,
          expiry,
          deviceLimit: faDigits(this.config.get('SPOTPLAYER_DEVICE_LIMIT', { infer: true })),
        },
        entityType: 'enrollment',
        entityId: input.enrollmentId,
      });
    } catch (error) {
      this.logger.warn(`Enrollment notification failed: ${String(error)}`);
    }
  }

  /**
   * Ends every ACTIVE video license of one student in one course: the local
   * rows are revoked first (web-player access stops immediately), then the
   * SpotPlayer-side revocation runs best-effort and never throws.
   */
  private async revokeVideoLicenses(
    userId: string,
    courseId: string,
  ): Promise<void> {
    const revoked = await this.prisma.spotPlayerLicense.updateMany({
      where: { userId, courseId, status: SpotPlayerLicenseStatus.ACTIVE },
      data: {
        status: SpotPlayerLicenseStatus.REVOKED,
        revokedAt: new Date(),
        lastCheckedAt: new Date(),
      },
    });
    if (revoked.count === 0) return;
    const licenses = await this.prisma.spotPlayerLicense.findMany({
      where: { userId, courseId, status: SpotPlayerLicenseStatus.REVOKED },
      select: { id: true },
    });
    for (const license of licenses) {
      await this.spotplayer.revokeRemote(license.id);
    }
  }

  async requireActiveEnrollment(userId: string, courseId: string) {
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (!enrollment) {
      throw new ForbiddenException(
        'برای دسترسی به این دوره باید در آن ثبت‌نام کنی.',
      );
    }
    if (enrollment.status !== EnrollmentStatus.ACTIVE) {
      throw new ForbiddenException('ثبت‌نام تو در این دوره فعال نیست.');
    }
    if (enrollment.expiresAt && enrollment.expiresAt.getTime() < Date.now()) {
      await this.prisma.enrollment.update({
        where: { id: enrollment.id },
        data: { status: EnrollmentStatus.EXPIRED },
      });
      throw new ForbiddenException('دسترسی تو به این دوره منقضی شده است.');
    }
    return enrollment;
  }

  async hasActiveAccess(userId: string, courseId: string): Promise<boolean> {
    try {
      await this.requireActiveEnrollment(userId, courseId);
      return true;
    } catch {
      return false;
    }
  }

  private serializeEnrollment(enrollment: {
    id: string;
    userId: string;
    courseId: string;
    status: EnrollmentStatus;
    source: string;
    expiresAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: enrollment.id,
      userId: enrollment.userId,
      courseId: enrollment.courseId,
      status: enrollment.status,
      source: enrollment.source,
      expiresAt: enrollment.expiresAt,
      createdAt: enrollment.createdAt,
      updatedAt: enrollment.updatedAt,
    };
  }
}
