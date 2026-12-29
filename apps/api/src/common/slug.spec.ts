import { slugify, uniqueSlug } from './slug.js';
import { pageOptions, paginate } from './pagination.js';
import { toCourseField, toPublicField } from '../catalog/catalog.service.js';

describe('slugify', () => {
  it('keeps Persian letters and normalizes whitespace', () => {
    expect(slugify('دورهٔ جامع پزشکی')).toBe('دوره-جامع-پزشکی');
  });

  it('strips punctuation and collapses hyphens', () => {
    expect(slugify('  Hello,   World!!  ')).toBe('hello-world');
  });

  it('falls back when nothing usable remains', () => {
    expect(slugify('!!!')).toBe('item');
    expect(slugify('!!!', 'course')).toBe('course');
  });

  it('appends a random suffix for uniqueness', () => {
    const slug = uniqueSlug('دوره');
    expect(slug).toMatch(/^دوره-[0-9a-f]{6}$/);
  });
});

describe('pagination', () => {
  it('clamps invalid and oversized values', () => {
    expect(pageOptions(0, 0)).toMatchObject({ page: 1, limit: 20, skip: 0 });
    expect(pageOptions(3, 500)).toMatchObject({ page: 3, limit: 100, skip: 200 });
  });

  it('computes total pages', () => {
    const result = paginate([1, 2], 45, pageOptions(1, 20));
    expect(result.totalPages).toBe(3);
  });
});

describe('course field mapping', () => {
  it('round-trips enum and public values', () => {
    expect(toPublicField('EXP')).toBe('exp');
    expect(toPublicField('MATH')).toBe('math');
    expect(toPublicField('HUM')).toBe('hum');
    expect(toCourseField('exp')).toBe('EXP');
    expect(toCourseField('unknown')).toBeNull();
  });
});
