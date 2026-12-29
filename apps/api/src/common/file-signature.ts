import { BadRequestException } from '@nestjs/common';
import { extname } from 'node:path';

export type MagicKind = 'pdf' | 'png' | 'jpeg' | 'webp' | 'zip' | 'mp4';

export interface AllowedFileType {
  ext: string;
  mimes: string[];
  magic: MagicKind;
}

/** Formats accepted for educational file uploads. */
export const EDUCATIONAL_FILE_TYPES: AllowedFileType[] = [
  { ext: 'pdf', mimes: ['application/pdf'], magic: 'pdf' },
  {
    ext: 'docx',
    mimes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    magic: 'zip',
  },
  {
    ext: 'xlsx',
    mimes: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ],
    magic: 'zip',
  },
  {
    ext: 'pptx',
    mimes: [
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ],
    magic: 'zip',
  },
  { ext: 'zip', mimes: ['application/zip', 'application/x-zip-compressed'], magic: 'zip' },
  { ext: 'png', mimes: ['image/png'], magic: 'png' },
  { ext: 'jpg', mimes: ['image/jpeg'], magic: 'jpeg' },
  { ext: 'jpeg', mimes: ['image/jpeg'], magic: 'jpeg' },
  { ext: 'webp', mimes: ['image/webp'], magic: 'webp' },
  { ext: 'mp4', mimes: ['video/mp4'], magic: 'mp4' },
];

/** Formats accepted for article images. */
export const IMAGE_FILE_TYPES: AllowedFileType[] = [
  { ext: 'png', mimes: ['image/png'], magic: 'png' },
  { ext: 'jpg', mimes: ['image/jpeg'], magic: 'jpeg' },
  { ext: 'jpeg', mimes: ['image/jpeg'], magic: 'jpeg' },
  { ext: 'webp', mimes: ['image/webp'], magic: 'webp' },
];

export interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/** Inspects leading bytes to identify the real file format. */
export function detectMagic(buffer: Buffer): MagicKind | null {
  if (!buffer || buffer.length < 4) return null;
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-') {
    return 'pdf';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buffer.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'webp';
  }
  if (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 ||
      buffer[2] === 0x05 ||
      buffer[2] === 0x07)
  ) {
    return 'zip';
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(4, 8).toString('latin1') === 'ftyp'
  ) {
    return 'mp4';
  }
  return null;
}

export function sanitizeFileName(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop() ?? 'file';
  // Strip control chars and path separators; keep Persian/Unicode names.
  const cleaned = Array.from(base)
    .filter((ch) => ch.charCodeAt(0) >= 0x20 && !'<>:"/\\|?*'.includes(ch))
    .join('');
  return cleaned.trim().slice(0, 200) || 'file';
}

/**
 * Validates an uploaded file against an allowlist using its real magic
 * bytes (never trusting the client-declared MIME type alone).
 */
export function validateUploadedFile(
  file: UploadedFileLike,
  allowed: AllowedFileType[],
  maxBytes: number,
): { ext: string; mimeType: string; magic: MagicKind } {
  if (!file || !file.buffer || file.size <= 0) {
    throw new BadRequestException('فایلی ارسال نشده است.');
  }
  if (file.size > maxBytes) {
    throw new BadRequestException(
      `حجم فایل بیشتر از حد مجاز (${Math.round(maxBytes / (1024 * 1024))} مگابایت) است.`,
    );
  }
  const ext = extname(file.originalname).toLowerCase().replace(/^\./, '');
  const rule = allowed.find((item) => item.ext === ext);
  if (!rule) {
    throw new BadRequestException(
      `فرمت فایل مجاز نیست. فرمت‌های مجاز: ${allowed.map((item) => item.ext).join(', ')}`,
    );
  }
  const magic = detectMagic(file.buffer);
  if (!magic || magic !== rule.magic) {
    throw new BadRequestException(
      'محتوای فایل با فرمت اعلام‌شده هم‌خوانی ندارد.',
    );
  }
  const declared = (file.mimetype || '').toLowerCase();
  if (
    declared &&
    declared !== 'application/octet-stream' &&
    !rule.mimes.includes(declared)
  ) {
    throw new BadRequestException(
      'نوع فایل (MIME) با فرمت اعلام‌شده هم‌خوانی ندارد.',
    );
  }
  return {
    ext,
    mimeType: rule.mimes.includes(declared) ? declared : rule.mimes[0],
    magic,
  };
}
