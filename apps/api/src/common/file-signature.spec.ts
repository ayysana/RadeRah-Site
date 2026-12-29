import { BadRequestException } from '@nestjs/common';
import {
  detectMagic,
  EDUCATIONAL_FILE_TYPES,
  IMAGE_FILE_TYPES,
  sanitizeFileName,
  validateUploadedFile,
} from './file-signature.js';

const PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
const MP4 = Buffer.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
]);

describe('detectMagic', () => {
  it('identifies supported formats from leading bytes', () => {
    expect(detectMagic(PDF)).toBe('pdf');
    expect(detectMagic(PNG)).toBe('png');
    expect(detectMagic(JPEG)).toBe('jpeg');
    expect(detectMagic(ZIP)).toBe('zip');
    expect(detectMagic(MP4)).toBe('mp4');
    expect(detectMagic(Buffer.from('plain text'))).toBeNull();
  });
});

describe('validateUploadedFile', () => {
  it('accepts a real PDF with a matching extension', () => {
    const result = validateUploadedFile(
      {
        originalname: 'notes.pdf',
        mimetype: 'application/pdf',
        size: PDF.length,
        buffer: PDF,
      },
      EDUCATIONAL_FILE_TYPES,
      1024 * 1024,
    );
    expect(result).toEqual({ ext: 'pdf', mimeType: 'application/pdf', magic: 'pdf' });
  });

  it('rejects a file whose content does not match its extension', () => {
    expect(() =>
      validateUploadedFile(
        {
          originalname: 'fake.pdf',
          mimetype: 'application/pdf',
          size: PNG.length,
          buffer: PNG,
        },
        EDUCATIONAL_FILE_TYPES,
        1024 * 1024,
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects disallowed extensions', () => {
    expect(() =>
      validateUploadedFile(
        {
          originalname: 'run.exe',
          mimetype: 'application/octet-stream',
          size: 10,
          buffer: Buffer.from('MZ12345678'),
        },
        EDUCATIONAL_FILE_TYPES,
        1024 * 1024,
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects oversized files', () => {
    expect(() =>
      validateUploadedFile(
        {
          originalname: 'big.pdf',
          mimetype: 'application/pdf',
          size: 2 * 1024 * 1024,
          buffer: PDF,
        },
        EDUCATIONAL_FILE_TYPES,
        1024 * 1024,
      ),
    ).toThrow(/حجم/);
  });

  it('accepts images for article covers and rejects PDFs', () => {
    expect(
      validateUploadedFile(
        { originalname: 'cover.png', mimetype: 'image/png', size: PNG.length, buffer: PNG },
        IMAGE_FILE_TYPES,
        1024 * 1024,
      ).ext,
    ).toBe('png');
    expect(() =>
      validateUploadedFile(
        { originalname: 'cover.pdf', mimetype: 'application/pdf', size: PDF.length, buffer: PDF },
        IMAGE_FILE_TYPES,
        1024 * 1024,
      ),
    ).toThrow(BadRequestException);
  });
});

describe('sanitizeFileName', () => {
  it('strips path segments and control characters', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('جزوه\u0000 ریاضی.pdf')).toBe('جزوه ریاضی.pdf');
  });
});
