import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  BannerPosition,
  ConsultationFormat,
  ConsultationSlotStatus,
  CmsPageStatus,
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

/* ======================= Phase 13: CMS content ======================= */

/** Operator-editable starter pages and a welcome banner (idempotent by slug). */
export async function seedCms(prisma: PrismaClient): Promise<void> {
  const pages: Array<{
    slug: string;
    title: string;
    seoTitle?: string;
    seoDescription?: string;
    blocks: Prisma.InputJsonValue[];
  }> = [
    {
      slug: 'about',
      title: 'دربارهٔ رَدِ راه',
      seoTitle: 'دربارهٔ رَدِ راه — پلتفرم مشاورهٔ کنکور',
      seoDescription: 'رَدِ راه از کجا آمد و چرا برای داوطلبان کنکور ساخته شد.',
      blocks: [
        { type: 'heading', text: 'رَدِ راه؛ نقشهٔ راه داوطلبان کنکور' },
        {
          type: 'paragraph',
          text: 'رَدِ راه با یک مشاهدهٔ ساده شروع شد: داوطلب کنکور بیش از آنکه به درس‌های بیشتر نیاز داشته باشد، به نقشهٔ راه روشمند، مشاورهٔ واقعی و انتخاب‌های آگاهانه نیاز دارد. ما همان نقشه را با مشاورهٔ رتبه‌برتر، سمینارهای معرفی رشته و دوره‌های تخصصی در اختیار تو می‌گذاریم.',
        },
        { type: 'heading', text: 'چه کار می‌کنیم؟' },
        {
          type: 'list',
          text: 'خدمات اصلی رَدِ راه:',
          items: [
            'مشاورهٔ فردی آنلاین و حضوری با مشاورهای رتبه‌برتر',
            'سمینارهای زندهٔ معرفی رشته‌ها با متخصصان شاغل',
            'دوره‌های تخصصی ریاضی، تجربی و انسانی با پخش محافظت‌شده',
            'جزوه‌ها و فایل‌های آموزشی رایگان',
          ],
        },
        { type: 'cta', text: 'هنوز مطمئنی؟ با یک جلسهٔ مشاوره شروع کن.', linkUrl: '/konkur', linkLabel: 'رزرو مشاوره' },
      ],
    },
    {
      slug: 'rules',
      title: 'قوانین و مقررات',
      seoTitle: 'قوانین و مقررات رَدِ راه',
      seoDescription: 'شرایط استفاده از دوره‌ها، سمینارها و خدمات مشاورهٔ رَدِ راه.',
      blocks: [
        { type: 'heading', text: 'شرایط استفاده' },
        {
          type: 'faq',
          faq: [
            { q: 'دوره‌ها تا چه زمانی در دسترس هستند؟', a: 'تا روز اعلام نتایج کنکور همان سال فعال است و آپدیت‌های محتوایی رایگان اضافه می‌شود.' },
            { q: 'اگر از دوره راضی نبودم چه می‌شود؟', a: 'تا ۷ روز پس از خرید، در صورت تماشای کمتر از ۲۰٪ محتوا، کل مبلغ بازگردانده می‌شود.' },
            { q: 'لایسنس ویدیوها شخصی است؟', a: 'بله؛ لایسنس با شمارهٔ موبایل شما واترمارک می‌شود و حداکثر روی دستگاه‌های ثبت‌شده پخش می‌شود. به اشتراک‌گذاری آن، دسترسی را باطل می‌کند.' },
            { q: 'لغو جلسهٔ مشاوره چطور است؟', a: 'تا پیش از شروع جلسه از داشبورد قابل لغو است؛ مبلغ جلسهٔ لغوشده به کیف پول یا کارت بازمی‌گردد.' },
            { q: 'سمینارها ضبط می‌شوند؟', a: 'بله؛ فیلم سمینار برای ثبت‌نام‌کنندگان تأییدشده در داشبورد قرار می‌گیرد.' },
          ],
        },
      ],
    },
  ];

  for (const page of pages) {
    const existing = await prisma.cmsPage.findUnique({ where: { slug: page.slug } });
    const fields = {
      title: page.title,
      blocks: page.blocks,
      seoTitle: page.seoTitle ?? null,
      seoDescription: page.seoDescription ?? null,
      status: CmsPageStatus.PUBLISHED,
    };
    if (existing) {
      await prisma.cmsPage.update({ where: { id: existing.id }, data: fields });
    } else {
      await prisma.cmsPage.create({
        data: { slug: page.slug, ...fields, publishedAt: new Date() },
      });
    }
  }

  // Welcome banner on the home strip (only if the position is empty).
  const bannerCount = await prisma.banner.count({ where: { position: BannerPosition.HOME_STRIP } });
  if (bannerCount === 0) {
    await prisma.banner.create({
      data: {
        position: BannerPosition.HOME_STRIP,
        title: 'هفتهٔ معرفی رشته‌ها',
        subtitle: 'سمینار زندهٔ پزشکی، مهندسی کامپیوتر و حقوق با متخصصان شاغل — ظرفیت محدود',
        linkUrl: '/seminars',
        buttonLabel: 'دیدن سمینارها',
        order: 1,
        isActive: true,
      },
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
    await seedCms(prisma);
    console.log('Seed completed: catalog, booking catalog and CMS content are up to date.');
  } finally {
    await prisma.$disconnect();
  }
}

const invokedDirectly =
  process.argv[1]?.endsWith('seed.js') || process.argv[1]?.endsWith('seed.ts');
if (invokedDirectly) {
  await main();
}
