import { randomBytes } from 'node:crypto';

/**
 * Builds a URL-safe slug from Persian or Latin text. Persian letters and
 * digits are preserved (they are valid in URLs), whitespace becomes a
 * hyphen, and everything else is stripped.
 */
export function slugify(input: string, fallback = 'item'): string {
  const slug = input
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{N}-]+/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return slug.length > 0 ? slug : fallback;
}

/** Appends a short random suffix so generated slugs stay unique. */
export function uniqueSlug(base: string): string {
  return `${slugify(base)}-${randomBytes(3).toString('hex')}`;
}
