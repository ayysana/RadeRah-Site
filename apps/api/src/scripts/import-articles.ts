import 'reflect-metadata';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, basename, extname } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { sanitizeHtml } from '../common/sanitize.js';
import { ContentCategoryKind, ContentStatus } from '../generated/prisma/enums.js';

/**
 * Article import CLI — loads the owner's existing article files into the CMS.
 *
 *   node dist/scripts/import-articles.js --dir ./content/articles [--category "راهنمای مطالعه"]
 *        [--author-email editor@raderah.ir] [--publish] [--overwrite] [--dry-run]
 *
 * Input: one `.html` file per article. The body is the file content after an
 * optional front-matter comment:
 *
 *   <!--
 *   title: چطور برای کنکور برنامه‌ریزی کنیم؟
 *   slug: how-to-plan            (default: file name without extension)
 *   excerpt: یک جملهٔ کوتاه
 *   tags: کنکور, برنامه‌ریزی
 *   category: راهنمای مطالعه    (default: --category, created on first use)
 *   seoTitle: …                  (optional)
 *   seoDescription: …            (optional)
 *   published: true              (default: false → draft, or --publish for all)
 *   -->
 *   <h2>…</h2><p>…</p>
 *
 * - Every body is run through the same HTML sanitizer the admin editor uses.
 * - Importing is idempotent: an article with an existing slug is skipped unless
 *   `--overwrite` is given. Nothing is ever deleted.
 * - `--dry-run` reports what would be imported without touching the database.
 */

function arg(name: string): string | undefined {
  const argv = process.argv.slice(2);
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
}

const has = (name: string): boolean => process.argv.slice(2).includes(`--${name}`);

interface FrontMatter {
  title?: string;
  slug?: string;
  excerpt?: string;
  tags?: string[];
  category?: string;
  seoTitle?: string;
  seoDescription?: string;
  published?: boolean;
}

/** Splits an optional leading `<!-- key: value -->` block from the HTML body. */
function splitFrontMatter(raw: string): { meta: FrontMatter; body: string } {
  const match = raw.match(/^\s*<!--\s*([\s\S]*?)-->/);
  if (!match || !/^\s*\w[\w-]*\s*:/m.test(match[1])) return { meta: {}, body: raw };
  const meta: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return {
    meta: {
      title: meta.title,
      slug: meta.slug,
      excerpt: meta.excerpt,
      tags: meta.tags ? meta.tags.split(',').map((t) => t.trim()).filter(Boolean) : undefined,
      category: meta.category,
      seoTitle: meta.seoTitle,
      seoDescription: meta.seoDescription,
      published: meta.published ? ['true', '1', 'yes'].includes(meta.published.toLowerCase()) : undefined,
    },
    body: raw.slice(match[0].length).trim(),
  };
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u060C\u061F\u061B.,!?;:()«»"'“”]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}-]/gu, '')
    .slice(0, 80);
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  const dir = arg('dir');
  if (!databaseUrl) throw new Error('DATABASE_URL must be set.');
  if (!dir) throw new Error('Usage: node dist/scripts/import-articles.js --dir ./content/articles [--category name] [--author-email email] [--publish] [--overwrite] [--dry-run]');

  const dryRun = has('dry-run');
  const overwrite = has('overwrite');
  const publishAll = has('publish');
  const defaultCategory = arg('category');
  const authorEmail = arg('author-email')?.toLowerCase();

  const adapter = new PrismaPg({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter });

  try {
    const files = (await readdir(dir))
      .filter((f) => extname(f).toLowerCase() === '.html')
      .sort();
    if (files.length === 0) throw new Error(`No .html files found in ${dir}`);

    const author = authorEmail
      ? await prisma.user.findUnique({ where: { email: authorEmail }, select: { id: true, role: true } })
      : null;
    if (authorEmail && !author) throw new Error(`No user with e-mail ${authorEmail}; import aborted.`);

    const categoryCache = new Map<string, string>();
    const resolveCategory = async (name: string): Promise<string> => {
      const cached = categoryCache.get(name);
      if (cached) return cached;
      const existing = await prisma.contentCategory.findFirst({ where: { kind: ContentCategoryKind.ARTICLE, name } });
      if (existing) {
        categoryCache.set(name, existing.id);
        return existing.id;
      }
      if (dryRun) return '';
      const created = await prisma.contentCategory.create({ data: { kind: ContentCategoryKind.ARTICLE, name, slug: slugify(name) || `cat-${Date.now()}` } });
      categoryCache.set(name, created.id);
      return created.id;
    };

    let created = 0;
    let updated = 0;
    let skipped = 0;
    let failed = 0;

    for (const file of files) {
      const path = join(dir, file);
      if (!(await stat(path)).isFile()) continue;
      try {
        const { meta, body } = splitFrontMatter(await readFile(path, 'utf8'));
        const title = meta.title ?? basename(file, extname(file));
        const slug = meta.slug ?? slugify(basename(file, extname(file)));
        if (!slug) throw new Error('cannot derive a slug; set "slug:" in the front matter');
        if (!body) throw new Error('file has no HTML body');

        const existing = await prisma.article.findUnique({ where: { slug } });
        if (existing && !overwrite) {
          skipped += 1;
          console.log(`skip   ${slug} (already exists)`);
          continue;
        }

        const categoryName = meta.category ?? defaultCategory;
        const categoryId = categoryName ? await resolveCategory(categoryName) : null;
        const status: ContentStatus = meta.published ?? publishAll ? ContentStatus.PUBLISHED : ContentStatus.DRAFT;
        const data = {
          title,
          excerpt: meta.excerpt ?? null,
          content: sanitizeHtml(body),
          categoryId,
          tags: meta.tags ?? [],
          seoTitle: meta.seoTitle ?? null,
          seoDescription: meta.seoDescription ?? null,
          status,
          authorId: author?.id ?? null,
          publishedAt: status === ContentStatus.PUBLISHED ? (existing?.publishedAt ?? new Date()) : null,
        };

        if (dryRun) {
          console.log(`${existing ? 'update' : 'create'} ${slug}  ← ${file}  (${status})`);
          continue;
        }
        await prisma.article.upsert({ where: { slug }, create: { slug, ...data }, update: data });
        if (existing) updated += 1;
        else created += 1;
        console.log(`${existing ? 'update' : 'create'} ${slug}  ← ${file}  (${status})`);
      } catch (error) {
        failed += 1;
        console.error(`FAIL   ${file}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    console.log(
      `${dryRun ? 'Dry run' : 'Import'} finished — created: ${created}, updated: ${updated}, skipped: ${skipped}, failed: ${failed}`,
    );
    if (failed > 0) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
