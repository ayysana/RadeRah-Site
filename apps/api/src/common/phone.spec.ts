import {
  formatIranianMobile,
  normalizeIranianMobile,
  toAsciiDigits,
  toE164,
} from './phone.js';

describe('toAsciiDigits', () => {
  it('converts Persian digits', () => {
    expect(toAsciiDigits('۰۹۱۲۳۴۵۶۷۸۹')).toBe('09123456789');
  });

  it('converts Arabic-Indic digits', () => {
    expect(toAsciiDigits('٠٩١٢٣٤٥٦٧٨٩')).toBe('09123456789');
  });

  it('leaves ASCII and letters untouched', () => {
    expect(toAsciiDigits('+98 (912) 345-6789')).toBe('+98 (912) 345-6789');
  });
});

describe('normalizeIranianMobile', () => {
  it.each([
    ['09123456789', '989123456789'],
    ['9123456789', '989123456789'],
    ['+989123456789', '989123456789'],
    ['+98 912 345 6789', '989123456789'],
    ['0098-912-345-6789', '989123456789'],
    ['00989123456789', '989123456789'],
    ['98 912 345 6789', '989123456789'],
    ['989123456789', '989123456789'],
    ['(0912) 345-6789', '989123456789'],
    ['۰۹۱۲ ۳۴۵ ۶۷۸۹', '989123456789'],
    ['+۹۸ ۹۱۲ ۳۴۵ ۶۷۸۹', '989123456789'],
    ['  ۰۹۱۲۳۴۵۶۷۸۹  ', '989123456789'],
    ['0912.345.6789', '989123456789'],
  ])('normalizes %p', (input, expected) => {
    expect(normalizeIranianMobile(input)).toBe(expected);
  });

  it.each([
    ['02112345678'], // landline
    ['912345678'], // too short
    ['91234567890'], // too long
    [''],
    ['abc'],
    ['+982112345678'],
    [null as unknown as string],
    [undefined as unknown as string],
  ])('rejects %p', (input) => {
    expect(normalizeIranianMobile(input)).toBeNull();
  });

  it('is idempotent on already-normalized values', () => {
    const normalized = normalizeIranianMobile('+98 912 345 6789');
    expect(normalizeIranianMobile(normalized!)).toBe(normalized);
  });
});

describe('formatting helpers', () => {
  it('formats for display', () => {
    expect(formatIranianMobile('989123456789')).toBe('0912 345 6789');
  });

  it('produces E.164 for delivery', () => {
    expect(toE164('989123456789')).toBe('+989123456789');
  });
});
