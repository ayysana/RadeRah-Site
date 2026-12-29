import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { CourseField, CourseStatus } from '../generated/prisma/enums.js';

/**
 * Idempotent database seed.
 *
 *   pnpm --filter @raderah/api db:seed
 *
 * Loads the preserved Persian course catalog (titles, descriptions,
 * instructors, sections and lessons) into the database. Re-running the
 * script updates existing rows by slug and never duplicates content.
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
    console.log('Seed completed: course catalog is up to date.');
  } finally {
    await prisma.$disconnect();
  }
}

const invokedDirectly =
  process.argv[1]?.endsWith('seed.js') || process.argv[1]?.endsWith('seed.ts');
if (invokedDirectly) {
  await main();
}
