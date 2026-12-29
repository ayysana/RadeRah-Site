import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { paginate, pageOptions } from '../common/pagination.js';
import {
  EDUCATIONAL_FILE_TYPES,
  sanitizeFileName,
  validateUploadedFile,
  type UploadedFileLike,
} from '../common/file-signature.js';
import { StorageService } from '../storage/storage.service.js';
import { ContentStatus, EnrollmentStatus, FileAccess } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type {
  CreateFileDto,
  QueryAdminFilesDto,
  QueryFilesDto,
  UpdateFileDto,
} from './dto/content.dto.js';

const FILE_INCLUDE = {
  category: { select: { id: true, slug: true, name: true } },
  course: { select: { id: true, title: true, slug: true } },
} satisfies Prisma.EducationalFileInclude;

type FileWithRelations = Prisma.EducationalFileGetPayload<{
  include: typeof FILE_INCLUDE;
}>;

@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  /* ============================== public ============================== */

  async listPublic(query: QueryFilesDto, userId?: string) {
    const options = pageOptions(query.page, query.limit);
    const where = await this.publicWhere(query);
    const [total, files] = await Promise.all([
      this.prisma.educationalFile.count({ where }),
      this.prisma.educationalFile.findMany({
        where,
        orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
        skip: options.skip,
        take: options.take,
        include: FILE_INCLUDE,
      }),
    ]);
    const activeCourses = await this.activeCourseIds(userId);
    return paginate(
      files.map((file) => this.serialize(file, canDownload(file, activeCourses))),
      total,
      options,
    );
  }

  async getPublic(id: string, userId?: string) {
    const file = await this.prisma.educationalFile.findFirst({
      where: { id, status: ContentStatus.PUBLISHED },
      include: FILE_INCLUDE,
    });
    if (!file) throw new NotFoundException('File not found.');
    const activeCourses = await this.activeCourseIds(userId);
    return this.serialize(file, canDownload(file, activeCourses));
  }

  /**
   * Issues a short-lived signed download URL after enforcing the file's
   * access policy (PUBLIC, or ENROLLED with an active enrollment).
   */
  async createDownloadLink(id: string, userId?: string) {
    const file = await this.prisma.educationalFile.findFirst({
      where: { id, status: ContentStatus.PUBLISHED },
      include: FILE_INCLUDE,
    });
    if (!file) throw new NotFoundException('File not found.');

    if (file.access === FileAccess.ENROLLED) {
      if (!userId) {
        throw new ForbiddenException(
          'برای دانلود این فایل باید وارد حساب خود شوی و در دوره ثبت‌نام کنی.',
        );
      }
      const activeCourses = await this.activeCourseIds(userId);
      if (!canDownload(file, activeCourses)) {
        throw new ForbiddenException(
          'برای دانلود این فایل باید در دورهٔ مرتبط ثبت‌نام کنی.',
        );
      }
    }

    const ttl = this.config.get('STORAGE_DOWNLOAD_TTL_SECONDS', { infer: true });
    const signed = await this.storage.getSignedDownloadUrl(file.storageKey, {
      expiresInSeconds: ttl,
      downloadName: file.originalName,
    });
    await this.prisma.educationalFile.update({
      where: { id },
      data: { downloadCount: { increment: 1 } },
    });

    return {
      url: signed.url,
      expiresAt: signed.expiresAt,
      fileName: file.originalName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
    };
  }

  /** Verifies and resolves a local signed-download request. */
  async resolveLocalDownload(key: string, expires: number, sig: string) {
    if (!this.storage.verifyLocalSignature(key, expires, sig)) {
      throw new ForbiddenException('لینک دانلود نامعتبر یا منقضی شده است.');
    }
    const file = await this.prisma.educationalFile.findUnique({
      where: { storageKey: key },
      select: { storageKey: true, originalName: true, mimeType: true },
    });
    if (!file) throw new NotFoundException('File not found.');
    return {
      filePath: this.storage.localPath(file.storageKey),
      originalName: file.originalName,
      mimeType: file.mimeType,
    };
  }

  /* ============================== admin ============================== */

  async adminList(query: QueryAdminFilesDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.EducationalFileWhereInput = {};
    if (
      query.status &&
      Object.values(ContentStatus).includes(query.status as ContentStatus)
    ) {
      where.status = query.status as ContentStatus;
    }
    if (query.category) {
      const category = await this.prisma.contentCategory.findFirst({
        where: {
          kind: 'FILE',
          OR: [{ id: query.category }, { slug: query.category }],
        },
        select: { id: true },
      });
      if (category) where.categoryId = category.id;
    }
    if (query.courseId) where.courseId = query.courseId;
    if (query.subject?.trim()) where.subject = query.subject.trim();
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { originalName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [total, files] = await Promise.all([
      this.prisma.educationalFile.count({ where }),
      this.prisma.educationalFile.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
        include: FILE_INCLUDE,
      }),
    ]);
    return paginate(
      files.map((file) => this.serialize(file, true, true)),
      total,
      options,
    );
  }

  async adminGet(id: string) {
    const file = await this.prisma.educationalFile.findUnique({
      where: { id },
      include: FILE_INCLUDE,
    });
    if (!file) throw new NotFoundException('File not found.');
    return this.serialize(file, true, true);
  }

  async adminUpload(file: UploadedFileLike, dto: CreateFileDto, actorId: string) {
    const maxBytes =
      this.config.get('STORAGE_MAX_FILE_MB', { infer: true }) * 1024 * 1024;
    const validated = validateUploadedFile(
      file,
      EDUCATIONAL_FILE_TYPES,
      maxBytes,
    );

    if (dto.categoryId) {
      await this.requireFileCategory(dto.categoryId);
    }
    if (dto.courseId) {
      const course = await this.prisma.course.findUnique({
        where: { id: dto.courseId },
        select: { id: true },
      });
      if (!course) throw new NotFoundException('Course not found.');
    }

    const key = this.buildStorageKey('files', validated.ext);
    await this.storage.putObject({
      key,
      body: file.buffer,
      contentType: validated.mimeType,
    });

    const status = dto.status ?? ContentStatus.DRAFT;
    const created = await this.prisma.educationalFile.create({
      data: {
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        categoryId: dto.categoryId ?? null,
        courseId: dto.courseId ?? null,
        subject: dto.subject?.trim() || null,
        fileName: key.split('/').pop() ?? key,
        originalName: sanitizeFileName(file.originalname),
        mimeType: validated.mimeType,
        sizeBytes: file.size,
        storageKey: key,
        storageDriver: this.storage.driver,
        access: dto.access ?? FileAccess.PUBLIC,
        status,
        uploadedById: actorId,
        publishedAt: status === ContentStatus.PUBLISHED ? new Date() : null,
      },
      include: FILE_INCLUDE,
    });
    await this.audit.record('content.file_uploaded', {
      userId: actorId,
      entityType: 'educational_file',
      entityId: created.id,
      metadata: { sizeBytes: file.size, mimeType: validated.mimeType },
    });
    return this.serialize(created, true, true);
  }

  async adminUpdate(id: string, dto: UpdateFileDto, actorId: string) {
    const existing = await this.prisma.educationalFile.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException('File not found.');
    if (dto.categoryId) await this.requireFileCategory(dto.categoryId);
    if (dto.courseId) {
      const course = await this.prisma.course.findUnique({
        where: { id: dto.courseId },
        select: { id: true },
      });
      if (!course) throw new NotFoundException('Course not found.');
    }

    const data: Prisma.EducationalFileUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.description !== undefined) {
      data.description = dto.description?.trim() || null;
    }
    if (dto.categoryId !== undefined) {
      data.category = dto.categoryId
        ? { connect: { id: dto.categoryId } }
        : { disconnect: true };
    }
    if (dto.courseId !== undefined) {
      data.course = dto.courseId
        ? { connect: { id: dto.courseId } }
        : { disconnect: true };
    }
    if (dto.subject !== undefined) {
      data.subject = dto.subject?.trim() || null;
    }
    if (dto.access !== undefined) data.access = dto.access;
    if (dto.status !== undefined) {
      data.status = dto.status;
      if (dto.status === ContentStatus.PUBLISHED && !existing.publishedAt) {
        data.publishedAt = new Date();
      }
      if (dto.status === ContentStatus.ARCHIVED) {
        data.archivedAt = new Date();
      }
    }

    const updated = await this.prisma.educationalFile.update({
      where: { id },
      data,
      include: FILE_INCLUDE,
    });
    await this.audit.record('content.file_updated', {
      userId: actorId,
      entityType: 'educational_file',
      entityId: id,
    });
    return this.serialize(updated, true, true);
  }

  async adminSetStatus(id: string, status: ContentStatus, actorId: string) {
    const existing = await this.prisma.educationalFile.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException('File not found.');
    const updated = await this.prisma.educationalFile.update({
      where: { id },
      data: {
        status,
        ...(status === ContentStatus.PUBLISHED && !existing.publishedAt
          ? { publishedAt: new Date() }
          : {}),
        ...(status === ContentStatus.ARCHIVED
          ? { archivedAt: new Date() }
          : {}),
      },
      include: FILE_INCLUDE,
    });
    await this.audit.record(`content.file_${status.toLowerCase()}`, {
      userId: actorId,
      entityType: 'educational_file',
      entityId: id,
    });
    return this.serialize(updated, true, true);
  }

  async adminDelete(id: string, actorId: string) {
    const existing = await this.prisma.educationalFile.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException('File not found.');
    await this.storage.deleteObject(existing.storageKey).catch(() => undefined);
    await this.prisma.educationalFile.delete({ where: { id } });
    await this.audit.record('content.file_deleted', {
      userId: actorId,
      entityType: 'educational_file',
      entityId: id,
    });
    return { ok: true };
  }

  /* ============================== helpers ============================== */

  private async publicWhere(
    query: QueryFilesDto,
  ): Promise<Prisma.EducationalFileWhereInput> {
    const where: Prisma.EducationalFileWhereInput = {
      status: ContentStatus.PUBLISHED,
    };
    if (query.category) {
      const category = await this.prisma.contentCategory.findFirst({
        where: {
          kind: 'FILE',
          OR: [{ id: query.category }, { slug: query.category }],
        },
        select: { id: true },
      });
      if (!category) {
        where.id = '__none__';
      } else {
        where.categoryId = category.id;
      }
    }
    if (query.courseId) where.courseId = query.courseId;
    if (query.subject?.trim()) where.subject = query.subject.trim();
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { subject: { contains: search, mode: 'insensitive' } },
      ];
    }
    return where;
  }

  private async activeCourseIds(userId?: string): Promise<Set<string>> {
    if (!userId) return new Set();
    const enrollments = await this.prisma.enrollment.findMany({
      where: {
        userId,
        status: EnrollmentStatus.ACTIVE,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      select: { courseId: true },
    });
    return new Set(enrollments.map((entry) => entry.courseId));
  }

  private async requireFileCategory(id: string) {
    const category = await this.prisma.contentCategory.findUnique({
      where: { id },
    });
    if (!category || category.kind !== 'FILE') {
      throw new ConflictException('دسته‌بندی فایل انتخاب‌شده معتبر نیست.');
    }
    return category;
  }

  private buildStorageKey(prefix: string, ext: string): string {
    const now = new Date();
    const year = now.getUTCFullYear();
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    return `${prefix}/${year}/${month}/${randomBytes(16).toString('hex')}.${ext}`;
  }

  private serialize(
    file: FileWithRelations,
    canDownloadFile: boolean,
    includeStorageKey = false,
  ) {
    return {
      id: file.id,
      title: file.title,
      description: file.description,
      subject: file.subject,
      category: file.category,
      course: file.course,
      originalName: file.originalName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      access: file.access,
      status: file.status,
      downloadCount: file.downloadCount,
      canDownload: canDownloadFile,
      publishedAt: file.publishedAt,
      createdAt: file.createdAt,
      updatedAt: file.updatedAt,
      ...(includeStorageKey ? { storageKey: file.storageKey } : {}),
    };
  }
}

function canDownload(
  file: { access: FileAccess; courseId: string | null },
  activeCourses: Set<string>,
): boolean {
  if (file.access === FileAccess.PUBLIC) return true;
  if (file.courseId) return activeCourses.has(file.courseId);
  return activeCourses.size > 0;
}
