import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { paginate, pageOptions, type Paginated } from '../common/pagination.js';
import { slugify, uniqueSlug } from '../common/slug.js';
import {
  CourseField,
  CourseStatus,
  EnrollmentStatus,
} from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import type {
  CreateCourseDto,
  QueryCoursesDto,
  SectionInputDto,
  UpdateCourseDto,
} from './dto/course.dto.js';
import type {
  CreateCategoryDto,
  UpdateCategoryDto,
} from './dto/category.dto.js';
import type {
  CreateInstructorDto,
  UpdateInstructorDto,
} from './dto/instructor.dto.js';
import type { CreateReviewDto } from './dto/course.dto.js';

export type PublicField = 'exp' | 'math' | 'hum';

const FIELD_TO_PUBLIC: Record<CourseField, PublicField> = {
  [CourseField.EXP]: 'exp',
  [CourseField.MATH]: 'math',
  [CourseField.HUM]: 'hum',
};

const PUBLIC_TO_FIELD: Record<PublicField, CourseField> = {
  exp: CourseField.EXP,
  math: CourseField.MATH,
  hum: CourseField.HUM,
};

export function toPublicField(field: CourseField): PublicField {
  return FIELD_TO_PUBLIC[field] ?? 'exp';
}

export function toCourseField(field: string): CourseField | null {
  return PUBLIC_TO_FIELD[field.toLowerCase() as PublicField] ?? null;
}

const COURSE_LIST_INCLUDE = {
  category: { select: { id: true, slug: true, name: true } },
  instructor: { select: { id: true, name: true, bio: true, avatarUrl: true } },
  _count: { select: { enrollments: true, lessons: true, sections: true } },
} satisfies Prisma.CourseInclude;

const COURSE_DETAIL_INCLUDE = {
  category: { select: { id: true, slug: true, name: true } },
  instructor: { select: { id: true, name: true, bio: true, avatarUrl: true } },
  sections: {
    orderBy: { order: 'asc' },
    include: {
      lessons: {
        orderBy: { order: 'asc' },
      },
    },
  },
  _count: { select: { enrollments: true, lessons: true, sections: true } },
} satisfies Prisma.CourseInclude;

type CourseListItem = Prisma.CourseGetPayload<{
  include: typeof COURSE_LIST_INCLUDE;
}>;

type CourseDetail = Prisma.CourseGetPayload<{
  include: typeof COURSE_DETAIL_INCLUDE;
}>;

export interface RatingSummary {
  avg: number;
  count: number;
}

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /* ============================== categories ============================== */

  async listCategories(options: { includeInactive?: boolean } = {}) {
    const categories = await this.prisma.category.findMany({
      where: options.includeInactive ? {} : { isActive: true },
      orderBy: [{ order: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { courses: true, children: true } } },
    });

    const byParent = new Map<string | null, typeof categories>();
    for (const category of categories) {
      const key = category.parentId ?? null;
      const list = byParent.get(key) ?? [];
      list.push(category);
      byParent.set(key, list);
    }

    const build = (parentId: string | null): Array<Record<string, unknown>> =>
      (byParent.get(parentId) ?? []).map((category) => ({
        id: category.id,
        slug: category.slug,
        name: category.name,
        description: category.description,
        parentId: category.parentId,
        order: category.order,
        isActive: category.isActive,
        courseCount: category._count.courses,
        children: build(category.id),
      }));

    return build(null);
  }

  async createCategory(dto: CreateCategoryDto, actorId: string) {
    if (dto.parentId) await this.requireCategory(dto.parentId);
    const slug = await this.resolveCategorySlug(dto.slug ?? dto.name);
    const category = await this.prisma.category.create({
      data: {
        name: dto.name.trim(),
        slug,
        description: dto.description?.trim() || null,
        parentId: dto.parentId ?? null,
        order: dto.order ?? 0,
        isActive: dto.isActive ?? true,
      },
    });
    await this.audit.record('catalog.category_created', {
      userId: actorId,
      entityType: 'category',
      entityId: category.id,
    });
    return category;
  }

  async updateCategory(id: string, dto: UpdateCategoryDto, actorId: string) {
    await this.requireCategory(id);
    if (dto.parentId === id) {
      throw new BadRequestException('A category cannot be its own parent.');
    }
    if (dto.parentId) await this.requireCategory(dto.parentId);

    const data: Prisma.CategoryUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.slug !== undefined) {
      data.slug = await this.resolveCategorySlug(dto.slug, id);
    }
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.parentId !== undefined) {
      data.parent = dto.parentId
        ? { connect: { id: dto.parentId } }
        : { disconnect: true };
    }
    if (dto.order !== undefined) data.order = dto.order;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;

    const category = await this.prisma.category.update({ where: { id }, data });
    await this.audit.record('catalog.category_updated', {
      userId: actorId,
      entityType: 'category',
      entityId: id,
    });
    return category;
  }

  async deleteCategory(id: string, actorId: string) {
    await this.requireCategory(id);
    await this.prisma.category.delete({ where: { id } });
    await this.audit.record('catalog.category_deleted', {
      userId: actorId,
      entityType: 'category',
      entityId: id,
    });
    return { ok: true };
  }

  private async requireCategory(id: string) {
    const category = await this.prisma.category.findUnique({ where: { id } });
    if (!category) throw new NotFoundException('Category not found.');
    return category;
  }

  private async resolveCategorySlug(
    base: string,
    excludeId?: string,
  ): Promise<string> {
    const candidate = slugify(base, 'category');
    const existing = await this.prisma.category.findFirst({
      where: { slug: candidate, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { id: true },
    });
    return existing ? uniqueSlug(candidate) : candidate;
  }

  /* ============================== instructors ============================== */

  listInstructors() {
    return this.prisma.instructor.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { courses: true } } },
    });
  }

  async createInstructor(dto: CreateInstructorDto, actorId: string) {
    const instructor = await this.prisma.instructor.create({
      data: {
        name: dto.name.trim(),
        bio: dto.bio?.trim() || null,
        avatarUrl: dto.avatarUrl ?? null,
        userId: dto.userId ?? null,
      },
    });
    await this.audit.record('catalog.instructor_created', {
      userId: actorId,
      entityType: 'instructor',
      entityId: instructor.id,
    });
    return instructor;
  }

  async updateInstructor(id: string, dto: UpdateInstructorDto, actorId: string) {
    const existing = await this.prisma.instructor.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Instructor not found.');
    const instructor = await this.prisma.instructor.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
        ...(dto.avatarUrl !== undefined ? { avatarUrl: dto.avatarUrl } : {}),
        ...(dto.userId !== undefined ? { userId: dto.userId } : {}),
      },
    });
    await this.audit.record('catalog.instructor_updated', {
      userId: actorId,
      entityType: 'instructor',
      entityId: id,
    });
    return instructor;
  }

  async deleteInstructor(id: string, actorId: string) {
    const existing = await this.prisma.instructor.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Instructor not found.');
    await this.prisma.instructor.delete({ where: { id } });
    await this.audit.record('catalog.instructor_deleted', {
      userId: actorId,
      entityType: 'instructor',
      entityId: id,
    });
    return { ok: true };
  }

  /* ============================== public courses ============================== */

  async listPublicCourses(
    query: QueryCoursesDto,
  ): Promise<Paginated<Record<string, unknown>>> {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.CourseWhereInput = { status: CourseStatus.PUBLISHED };

    if (query.field) where.field = query.field;
    if (query.featured === 'true') where.featured = true;
    if (query.category) {
      const category = await this.findCategoryBySlugOrId(query.category);
      if (!category) {
        return paginate([], 0, options);
      }
      const children = await this.prisma.category.findMany({
        where: { parentId: category.id },
        select: { id: true },
      });
      where.categoryId = {
        in: [category.id, ...children.map((child) => child.id)],
      };
    }
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { teacherName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [total, courses] = await Promise.all([
      this.prisma.course.count({ where }),
      this.prisma.course.findMany({
        where,
        orderBy: [{ featured: 'desc' }, { publishedAt: 'desc' }, { createdAt: 'desc' }],
        skip: options.skip,
        take: options.take,
        include: COURSE_LIST_INCLUDE,
      }),
    ]);

    const ratings = await this.ratingMap(courses.map((course) => course.id));
    return paginate(
      courses.map((course) => this.toCourseListItem(course, ratings)),
      total,
      options,
    );
  }

  async getPublicCourse(
    slugOrId: string,
    userId?: string,
  ): Promise<Record<string, unknown>> {
    const course = await this.prisma.course.findFirst({
      where: {
        status: CourseStatus.PUBLISHED,
        OR: [{ id: slugOrId }, { slug: slugOrId }],
      },
      include: COURSE_DETAIL_INCLUDE,
    });
    if (!course) throw new NotFoundException('Course not found.');

    const [ratings, reviews, enrollment, progress] = await Promise.all([
      this.ratingMap([course.id]),
      this.prisma.review.findMany({
        where: { courseId: course.id, approved: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: { user: { select: { firstName: true, lastName: true } } },
      }),
      userId ? this.findActiveEnrollment(userId, course.id) : Promise.resolve(null),
      userId
        ? this.prisma.lessonProgress.findMany({
            where: { userId, lesson: { courseId: course.id } },
            select: { lessonId: true, completed: true },
          })
        : Promise.resolve([]),
    ]);

    const completed = new Set(
      progress.filter((entry) => entry.completed).map((entry) => entry.lessonId),
    );
    const enrolled = Boolean(enrollment);
    const allLessons = course.sections.flatMap((section) => section.lessons);
    const totalLessons = allLessons.length;
    const completedCount = allLessons.filter((lesson) =>
      completed.has(lesson.id),
    ).length;

    return {
      ...this.toCourseListItem(course, ratings),
      subtitle: course.subtitle,
      description: course.description,
      sections: course.sections.map((section) => ({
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
          locked: !enrolled && !lesson.isFreePreview,
          completed: completed.has(lesson.id),
        })),
      })),
      reviews: reviews.map((review) => ({
        id: review.id,
        rating: review.rating,
        comment: review.comment,
        createdAt: review.createdAt,
        userName:
          [review.user.firstName, review.user.lastName]
            .filter(Boolean)
            .join(' ') || 'دانشجوی رَدِ راه',
      })),
      enrolled,
      enrollment: enrollment
        ? {
            id: enrollment.id,
            status: enrollment.status,
            expiresAt: enrollment.expiresAt,
            createdAt: enrollment.createdAt,
          }
        : null,
      progress: {
        completed: completedCount,
        total: totalLessons,
        percent: totalLessons
          ? Math.round((completedCount / totalLessons) * 100)
          : 0,
      },
    };
  }

  /**
   * Returns a single lesson with video metadata. Only enrolled students
   * (or anyone for a free-preview lesson) receive the SpotPlayer lesson
   * key; the check is enforced here, server-side.
   */
  async getLessonAccess(
    courseSlugOrId: string,
    lessonId: string,
    userId?: string,
  ): Promise<Record<string, unknown>> {
    const course = await this.prisma.course.findFirst({
      where: {
        status: CourseStatus.PUBLISHED,
        OR: [{ id: courseSlugOrId }, { slug: courseSlugOrId }],
      },
      select: { id: true, title: true, slug: true },
    });
    if (!course) throw new NotFoundException('Course not found.');

    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, courseId: course.id },
    });
    if (!lesson) throw new NotFoundException('Lesson not found.');

    const enrollment = userId
      ? await this.findActiveEnrollment(userId, course.id)
      : null;
    const allowed = Boolean(enrollment) || lesson.isFreePreview;
    if (!allowed) {
      throw new ForbiddenException(
        'برای دسترسی به این درس باید در دوره ثبت‌نام کنی.',
      );
    }

    return {
      id: lesson.id,
      courseId: course.id,
      courseTitle: course.title,
      title: lesson.title,
      description: lesson.description,
      durationMinutes: lesson.durationMinutes,
      isFreePreview: lesson.isFreePreview,
      spotplayerLessonKey: lesson.spotplayerLessonKey,
      canTrackProgress: Boolean(enrollment),
    };
  }

  /* ============================== admin courses ============================== */

  async listAdminCourses(
    query: QueryCoursesDto,
  ): Promise<Paginated<Record<string, unknown>>> {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.CourseWhereInput = {};
    if (query.field) where.field = query.field;
    if (
      query.status &&
      Object.values(CourseStatus).includes(query.status as CourseStatus)
    ) {
      where.status = query.status as CourseStatus;
    }
    if (query.featured === 'true') where.featured = true;
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { slug: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (query.category) {
      const category = await this.findCategoryBySlugOrId(query.category);
      if (category) where.categoryId = category.id;
    }

    const [total, courses] = await Promise.all([
      this.prisma.course.count({ where }),
      this.prisma.course.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }],
        skip: options.skip,
        take: options.take,
        include: COURSE_LIST_INCLUDE,
      }),
    ]);
    const ratings = await this.ratingMap(courses.map((course) => course.id));
    return paginate(
      courses.map((course) => ({
        ...this.toCourseListItem(course, ratings),
        status: course.status,
        createdAt: course.createdAt,
        updatedAt: course.updatedAt,
      })),
      total,
      options,
    );
  }

  async getAdminCourse(id: string) {
    const course = await this.prisma.course.findUnique({
      where: { id },
      include: {
        ...COURSE_DETAIL_INCLUDE,
        reviews: {
          orderBy: { createdAt: 'desc' },
          include: { user: { select: { id: true, firstName: true, lastName: true } } },
        },
      },
    });
    if (!course) throw new NotFoundException('Course not found.');
    return course;
  }

  async createCourse(dto: CreateCourseDto, actorId: string) {
    if (dto.categoryId) await this.requireCategory(dto.categoryId);
    if (dto.instructorId) await this.requireInstructor(dto.instructorId);

    const slug = await this.resolveCourseSlug(dto.slug ?? dto.title);
    const status = dto.status ?? CourseStatus.DRAFT;
    const course = await this.prisma.course.create({
      data: {
        slug,
        title: dto.title.trim(),
        subtitle: dto.subtitle?.trim() || null,
        description: dto.description,
        field: dto.field,
        categoryId: dto.categoryId ?? null,
        instructorId: dto.instructorId ?? null,
        teacherName: dto.teacherName?.trim() || null,
        price: dto.price,
        compareAtPrice: dto.compareAtPrice ?? null,
        durationHours: dto.durationHours ?? 0,
        status,
        featured: dto.featured ?? false,
        coverImageUrl: dto.coverImageUrl ?? null,
        spotplayerCourseId: dto.spotplayerCourseId?.trim() || null,
        createdById: actorId,
        publishedAt: status === CourseStatus.PUBLISHED ? new Date() : null,
      },
    });

    if (dto.sections) {
      await this.syncSections(course.id, dto.sections);
    }

    await this.audit.record('catalog.course_created', {
      userId: actorId,
      entityType: 'course',
      entityId: course.id,
    });
    return this.getAdminCourse(course.id);
  }

  async updateCourse(id: string, dto: UpdateCourseDto, actorId: string) {
    const existing = await this.prisma.course.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Course not found.');
    if (dto.categoryId) await this.requireCategory(dto.categoryId);
    if (dto.instructorId) await this.requireInstructor(dto.instructorId);

    const data: Prisma.CourseUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.slug !== undefined) {
      data.slug = await this.resolveCourseSlug(dto.slug, id);
    }
    if (dto.subtitle !== undefined) data.subtitle = dto.subtitle?.trim() || null;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.field !== undefined) data.field = dto.field;
    if (dto.categoryId !== undefined) {
      data.category = dto.categoryId
        ? { connect: { id: dto.categoryId } }
        : { disconnect: true };
    }
    if (dto.instructorId !== undefined) {
      data.instructor = dto.instructorId
        ? { connect: { id: dto.instructorId } }
        : { disconnect: true };
    }
    if (dto.teacherName !== undefined) data.teacherName = dto.teacherName;
    if (dto.price !== undefined) data.price = dto.price;
    if (dto.compareAtPrice !== undefined) data.compareAtPrice = dto.compareAtPrice;
    if (dto.durationHours !== undefined) data.durationHours = dto.durationHours;
    if (dto.featured !== undefined) data.featured = dto.featured;
    if (dto.coverImageUrl !== undefined) data.coverImageUrl = dto.coverImageUrl;
    if (dto.spotplayerCourseId !== undefined) {
      data.spotplayerCourseId = dto.spotplayerCourseId?.trim() || null;
    }
    if (dto.status !== undefined) {
      data.status = dto.status;
      if (dto.status === CourseStatus.PUBLISHED && !existing.publishedAt) {
        data.publishedAt = new Date();
      }
      if (dto.status === CourseStatus.ARCHIVED) {
        data.archivedAt = new Date();
      }
    }

    await this.prisma.course.update({ where: { id }, data });
    if (dto.sections) {
      await this.syncSections(id, dto.sections);
    }
    await this.audit.record('catalog.course_updated', {
      userId: actorId,
      entityType: 'course',
      entityId: id,
    });
    return this.getAdminCourse(id);
  }

  async setCourseStatus(
    id: string,
    status: CourseStatus,
    actorId: string,
  ) {
    const existing = await this.prisma.course.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Course not found.');
    const course = await this.prisma.course.update({
      where: { id },
      data: {
        status,
        ...(status === CourseStatus.PUBLISHED && !existing.publishedAt
          ? { publishedAt: new Date() }
          : {}),
        ...(status === CourseStatus.ARCHIVED ? { archivedAt: new Date() } : {}),
      },
    });
    await this.audit.record(`catalog.course_${status.toLowerCase()}`, {
      userId: actorId,
      entityType: 'course',
      entityId: id,
    });
    return course;
  }

  async deleteCourse(id: string, actorId: string) {
    const existing = await this.prisma.course.findUnique({
      where: { id },
      include: { _count: { select: { enrollments: true } } },
    });
    if (!existing) throw new NotFoundException('Course not found.');
    if (existing._count.enrollments > 0) {
      throw new ConflictException(
        'این دوره دانشجوی فعال دارد؛ به‌جای حذف، آن را آرشیو کن.',
      );
    }
    await this.prisma.course.delete({ where: { id } });
    await this.audit.record('catalog.course_deleted', {
      userId: actorId,
      entityType: 'course',
      entityId: id,
    });
    return { ok: true };
  }

  private async syncSections(courseId: string, sections: SectionInputDto[]) {
    const existingSections = await this.prisma.courseSection.findMany({
      where: { courseId },
      include: { lessons: true },
    });
    const keepSectionIds = new Set(
      sections.map((section) => section.id).filter(Boolean) as string[],
    );

    for (const [index, sectionInput] of sections.entries()) {
      const existing = sectionInput.id
        ? existingSections.find((section) => section.id === sectionInput.id)
        : undefined;
      const section = existing
        ? await this.prisma.courseSection.update({
            where: { id: existing.id },
            data: {
              title: sectionInput.title.trim(),
              description: sectionInput.description?.trim() || null,
              order: sectionInput.order ?? index,
            },
          })
        : await this.prisma.courseSection.create({
            data: {
              courseId,
              title: sectionInput.title.trim(),
              description: sectionInput.description?.trim() || null,
              order: sectionInput.order ?? index,
            },
          });

      const lessons = sectionInput.lessons ?? [];
      const keepLessonIds = new Set(
        lessons.map((lesson) => lesson.id).filter(Boolean) as string[],
      );
      const existingLessons = existing?.lessons ?? [];
      if (existingLessons.length > 0) {
        await this.prisma.lesson.deleteMany({
          where: {
            sectionId: section.id,
            id: { notIn: [...keepLessonIds] },
          },
        });
      }

      for (const [lessonIndex, lessonInput] of lessons.entries()) {
        const existingLesson = lessonInput.id
          ? existingLessons.find((lesson) => lesson.id === lessonInput.id)
          : undefined;
        const lessonData = {
          title: lessonInput.title.trim(),
          description: lessonInput.description?.trim() || null,
          order: lessonInput.order ?? lessonIndex,
          durationMinutes: lessonInput.durationMinutes ?? 0,
          isFreePreview: lessonInput.isFreePreview ?? false,
          spotplayerLessonKey: lessonInput.spotplayerLessonKey?.trim() || null,
        };
        if (existingLesson) {
          await this.prisma.lesson.update({
            where: { id: existingLesson.id },
            data: lessonData,
          });
        } else {
          await this.prisma.lesson.create({
            data: { ...lessonData, courseId, sectionId: section.id },
          });
        }
      }
    }

    const deleteIds = existingSections
      .filter((section) => !keepSectionIds.has(section.id))
      .map((section) => section.id);
    if (deleteIds.length > 0) {
      await this.prisma.courseSection.deleteMany({
        where: { id: { in: deleteIds } },
      });
    }
  }

  /* ============================== reviews ============================== */

  async createReview(
    courseSlugOrId: string,
    userId: string,
    dto: CreateReviewDto,
  ) {
    const course = await this.prisma.course.findFirst({
      where: {
        status: CourseStatus.PUBLISHED,
        OR: [{ id: courseSlugOrId }, { slug: courseSlugOrId }],
      },
      select: { id: true },
    });
    if (!course) throw new NotFoundException('Course not found.');
    const enrollment = await this.findActiveEnrollment(userId, course.id);
    if (!enrollment) {
      throw new ForbiddenException(
        'فقط دانشجویان ثبت‌نام‌شده می‌توانند نظر ثبت کنند.',
      );
    }
    const existing = await this.prisma.review.findUnique({
      where: { courseId_userId: { courseId: course.id, userId } },
    });
    if (existing) {
      throw new ConflictException('برای این دوره قبلاً نظر ثبت کرده‌ای.');
    }
    return this.prisma.review.create({
      data: {
        courseId: course.id,
        userId,
        rating: dto.rating,
        comment: dto.comment.trim(),
      },
    });
  }

  async listAdminReviews(page?: number, limit?: number) {
    const options = pageOptions(page, limit);
    const [total, reviews] = await Promise.all([
      this.prisma.review.count(),
      this.prisma.review.findMany({
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
        include: {
          course: { select: { id: true, title: true } },
          user: { select: { id: true, firstName: true, lastName: true, phone: true } },
        },
      }),
    ]);
    return paginate(reviews, total, options);
  }

  async moderateReview(id: string, approved: boolean, actorId: string) {
    const review = await this.prisma.review.findUnique({ where: { id } });
    if (!review) throw new NotFoundException('Review not found.');
    const updated = await this.prisma.review.update({
      where: { id },
      data: { approved },
    });
    await this.audit.record('catalog.review_moderated', {
      userId: actorId,
      entityType: 'review',
      entityId: id,
      metadata: { approved },
    });
    return updated;
  }

  /* ============================== helpers ============================== */

  async findActiveEnrollment(userId: string, courseId: string) {
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (!enrollment) return null;
    if (enrollment.status !== EnrollmentStatus.ACTIVE) return null;
    if (enrollment.expiresAt && enrollment.expiresAt.getTime() < Date.now()) {
      await this.prisma.enrollment.update({
        where: { id: enrollment.id },
        data: { status: EnrollmentStatus.EXPIRED },
      });
      return null;
    }
    return enrollment;
  }

  private async requireInstructor(id: string) {
    const instructor = await this.prisma.instructor.findUnique({ where: { id } });
    if (!instructor) throw new NotFoundException('Instructor not found.');
    return instructor;
  }

  private async findCategoryBySlugOrId(value: string) {
    return this.prisma.category.findFirst({
      where: { OR: [{ id: value }, { slug: value }] },
    });
  }

  private async resolveCourseSlug(base: string, excludeId?: string) {
    const candidate = slugify(base, 'course');
    const existing = await this.prisma.course.findFirst({
      where: { slug: candidate, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { id: true },
    });
    return existing ? uniqueSlug(candidate) : candidate;
  }

  private async ratingMap(courseIds: string[]): Promise<Map<string, RatingSummary>> {
    if (courseIds.length === 0) return new Map();
    const groups = await this.prisma.review.groupBy({
      by: ['courseId'],
      where: { courseId: { in: courseIds }, approved: true },
      _avg: { rating: true },
      _count: { _all: true },
    });
    const map = new Map<string, RatingSummary>();
    for (const group of groups) {
      map.set(group.courseId, {
        avg: Number((group._avg.rating ?? 0).toFixed(1)),
        count: group._count._all,
      });
    }
    return map;
  }

  private toCourseListItem(
    course: CourseListItem | CourseDetail,
    ratings: Map<string, RatingSummary>,
  ) {
    return {
      id: course.id,
      slug: course.slug,
      title: course.title,
      subtitle: course.subtitle,
      field: toPublicField(course.field),
      category: course.category,
      instructor: course.instructor,
      teacherName:
        course.teacherName ?? course.instructor?.name ?? 'تیم آموزشی رَدِ راه',
      price: course.price,
      compareAtPrice: course.compareAtPrice,
      durationHours: course.durationHours,
      status: course.status,
      featured: course.featured,
      coverImageUrl: course.coverImageUrl,
      lessonCount: course._count.lessons,
      sectionCount: course._count.sections,
      studentCount: course._count.enrollments,
      rating: ratings.get(course.id) ?? { avg: 0, count: 0 },
      createdAt: course.createdAt,
      publishedAt: course.publishedAt,
    };
  }
}
