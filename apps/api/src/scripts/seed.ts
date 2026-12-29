import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import {
  ConsultationFormat,
  ConsultationSlotStatus,
  CourseField,
  CourseStatus,
  SeminarStatus,
} from '../generated/prisma/enums.js';

/**
 * Idempotent database seed.
 *
 *   pnpm --filter @raderah/api db:seed
 *
 * Loads the preserved Persian course catalog (titles, descriptions,
 * instructors, sections and lessons) into the database, plus the Phase 12
 * booking catalog (consultants, schedules and seminars). Re-running the
 * script updates existing rows by slug/name and never duplicates content.
 */

interface SeedLesson {
  title: string;
  order: number;
  durationMinutes: number;
  isFreePreview: boolean;
}
interface SeedSection {
  title: string;
  description: string;
  order: number;
  lessons: SeedLesson[];
}
interface SeedCourse {
  slug: string;
  title: string;
  description: string;
  field: 'EXP' | 'MATH' | 'HUM';
  categorySlug: string;
  instructorName: string;
  teacherName: string;
  price: number;
  compareAtPrice: number | null;
  durationHours: number;
  featured: boolean;
  sections: SeedSection[];
}
interface SeedCategory {
  slug: string;
  name: string;
  description: string;
  order: number;
  parentSlug: string | null;
}
interface SeedFile {
  categories: SeedCategory[];
  instructors: Array<{ name: string; bio: string }>;
  courses: SeedCourse[];
}

function loadSeedFile(): SeedFile {
  const url = new URL('../../prisma/seed/catalog.seed.json', import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')) as SeedFile;
}

export async function seedCatalog(prisma: PrismaClient): Promise<void> {
  const data = loadSeedFile();

  // Categories: parents first so child.parentId resolves.
  const categoryIds = new Map<string, string>();
  const ordered = [...data.categories].sort(
    (a, b) => Number(Boolean(a.parentSlug)) - Number(Boolean(b.parentSlug)),
  );
  for (const category of ordered) {
    const parentId = category.parentSlug
      ? (categoryIds.get(category.parentSlug) ?? null)
      : null;
    const row = await prisma.category.upsert({
      where: { slug: category.slug },
      update: {
        name: category.name,
        description: category.description,
        order: category.order,
        parentId,
      },
      create: {
        slug: category.slug,
        name: category.name,
        description: category.description,
        order: category.order,
        parentId,
      },
    });
    categoryIds.set(category.slug, row.id);
  }

  // Instructors.
  const instructorIds = new Map<string, string>();
  for (const instructor of data.instructors) {
    const existing = await prisma.instructor.findFirst({
      where: { name: instructor.name },
    });
    const row = existing
      ? await prisma.instructor.update({
          where: { id: existing.id },
          data: { bio: instructor.bio },
        })
      : await prisma.instructor.create({
          data: { name: instructor.name, bio: instructor.bio },
        });
    instructorIds.set(instructor.name, row.id);
  }

  // Courses, sections and lessons.
  for (const course of data.courses) {
    const existing = await prisma.course.findUnique({
      where: { slug: course.slug },
      include: { _count: { select: { sections: true } } },
    });
    const fields: {
      title: string;
      description: string;
      field: CourseField;
      categoryId: string | null;
      instructorId: string | null;
      teacherName: string;
      price: number;
      compareAtPrice: number | null;
      durationHours: number;
      featured: boolean;
      status: CourseStatus;
      publishedAt: Date;
    } = {
      title: course.title,
      description: course.description,
      field: CourseField[course.field],
      categoryId: categoryIds.get(course.categorySlug) ?? null,
      instructorId: instructorIds.get(course.instructorName) ?? null,
      teacherName: course.teacherName,
      price: course.price,
      compareAtPrice: course.compareAtPrice,
      durationHours: course.durationHours,
      featured: course.featured,
      status: CourseStatus.PUBLISHED,
      publishedAt: new Date(),
    };

    const row = existing
      ? await prisma.course.update({
          where: { id: existing.id },
          data: fields,
        })
      : await prisma.course.create({
          data: { slug: course.slug, ...fields },
        });

    // Only create sections/lessons on first seed so later admin edits are
    // never overwritten by re-running the seed.
    if (existing && existing._count.sections > 0) continue;

    for (const section of course.sections) {
      const sectionRow = await prisma.courseSection.create({
        data: {
          courseId: row.id,
          title: section.title,
          description: section.description,
          order: section.order,
        },
      });
      for (const lesson of section.lessons) {
        await prisma.lesson.create({
          data: {
            courseId: row.id,
            sectionId: sectionRow.id,
            title: lesson.title,
            order: lesson.order,
            durationMinutes: lesson.durationMinutes,
            isFreePreview: lesson.isFreePreview,
          },
        });
      }
    }
  }
}

/* ======================= Phase 12: booking catalog ======================= */

interface SeedConsultant {
  name: string;
  field: 'EXP' | 'MATH' | 'HUM';
  rank: string;
  yearsOfExperience: number;
  sessionsCount: number;
  rating: number;
  price: number;
  bio: string;
  tags: string[];
}
interface SeedSeminar {
  slug: string;
  title: string;
  field: 'EXP' | 'MATH' | 'HUM';
  teacherName: string;
  teacherBio: string;
  intro: string;
  agenda: Array<{ t: string; d: string }>;
  startInDays: number;
  startHour: number;
  durationMinutes: number;
  capacity: number;
  price: number;
}
interface BookingSeed {
  consultants: SeedConsultant[];
  slotTimes: string[];
  slotDays: number;
  seminars: SeedSeminar[];
}

function loadBookingSeed(): BookingSeed {
  const url = new URL('../../prisma/seed/booking.seed.json', import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')) as BookingSeed;
}

/** Local-time helper so seeded schedules read naturally in Tehran. */
function atLocalTime(daysFromNow: number, hour: number, minute = 0): Date {
  const base = new Date();
  base.setDate(base.getDate() + daysFromNow);
  base.setHours(hour, minute, 0, 0);
  return base;
}

/**
 * Seeds consultants, a rolling two-week schedule for each of them and the
 * seminar catalog. Idempotent: consultants upsert by name, seminars by slug
 * and slots by (consultantId, startsAt) — re-running never duplicates.
 */
export async function seedBooking(prisma: PrismaClient): Promise<void> {
  const data = loadBookingSeed();

  // Consultants.
  const consultantIds = new Map<string, string>();
  for (const consultant of data.consultants) {
    const existing = await prisma.consultant.findFirst({ where: { name: consultant.name } });
    const fields = {
      name: consultant.name,
      field: consultant.field,
      rank: consultant.rank,
      yearsOfExperience: consultant.yearsOfExperience,
      sessionsCount: consultant.sessionsCount,
      rating: consultant.rating,
      price: consultant.price,
      bio: consultant.bio,
      tags: consultant.tags,
      isActive: true,
    };
    const row = existing
      ? await prisma.consultant.update({ where: { id: existing.id }, data: fields })
      : await prisma.consultant.create({ data: fields });
    consultantIds.set(consultant.name, row.id);
  }

  // Rolling schedule: `slotDays` days × `slotTimes` times per consultant.
  // Past times are skipped so the schedule always stays in the future.
  for (const [name, consultantId] of consultantIds) {
    const consultant = data.consultants.find((c) => c.name === name)!;
    for (let day = 1; day <= data.slotDays; day += 1) {
      for (const [index, time] of data.slotTimes.entries()) {
        const [hour, minute] = time.split(':').map(Number);
        const startsAt = atLocalTime(day, hour, minute);
        if (startsAt.getTime() <= Date.now()) continue;
        // Give each consultant a realistic, non-identical schedule.
        if ((day + index) % 3 === 0) continue;
        await prisma.consultationSlot.upsert({
          where: { consultantId_startsAt: { consultantId, startsAt } },
          update: { price: consultant.price, status: ConsultationSlotStatus.OPEN },
          create: {
            consultantId,
            startsAt,
            durationMinutes: 60,
            format: (day + index) % 7 === 0 ? ConsultationFormat.INPERSON : ConsultationFormat.ONLINE,
            capacity: 1,
            price: consultant.price,
            status: ConsultationSlotStatus.OPEN,
          },
        });
      }
    }
  }

  // Seminars.
  for (const seminar of data.seminars) {
    const startsAt = atLocalTime(seminar.startInDays, seminar.startHour);
    const endsAt = new Date(startsAt.getTime() + seminar.durationMinutes * 60_000);
    const fields = {
      title: seminar.title,
      field: seminar.field,
      teacherName: seminar.teacherName,
      teacherBio: seminar.teacherBio,
      intro: seminar.intro,
      agenda: seminar.agenda,
      startsAt,
      endsAt,
      durationMinutes: seminar.durationMinutes,
      capacity: seminar.capacity,
      price: seminar.price,
      status: SeminarStatus.PUBLISHED,
      publishedAt: startsAt,
    };
    await prisma.seminar.upsert({
      where: { slug: seminar.slug },
      update: fields,
      create: { slug: seminar.slug, ...fields },
    });
  }
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run the seed script.');
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });
  try {
    await seedCatalog(prisma);
    await seedBooking(prisma);
    console.log('Seed completed: course catalog and booking catalog are up to date.');
  } finally {
    await prisma.$disconnect();
  }
}

const invokedDirectly =
  process.argv[1]?.endsWith('seed.js') || process.argv[1]?.endsWith('seed.ts');
if (invokedDirectly) {
  await main();
}
