import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import { paginate, pageOptions } from '../common/pagination.js';
import { decryptSecret, encryptSecret } from '../common/crypto.js';
import { CourseStatus, EnrollmentStatus, SpotPlayerLicenseStatus } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { SpotplayerClient, SpotplayerApiError } from './spotplayer.client.js';
import type { QueryLicensesDto } from './dto/spotplayer.dto.js';

const COOKIE_SYNC_TIMEOUT_MS = 8_000;
const COOKIE_VALUE_PATTERN = /X=([a-f0-9]{108});/;

type LicenseRow = Prisma.SpotPlayerLicenseGetPayload<Record<string, never>>;

@Injectable()
export class SpotplayerService {
  private readonly logger = new Logger(SpotplayerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly client: SpotplayerClient,
    private readonly audit: AuditService,
  ) {}

  /* ============================== status ============================== */

  status() {
    return {
      enabled: this.client.isEnabled(),
      configured: this.client.isConfigured(),
      webScriptUrl: this.config.get('SPOTPLAYER_WEB_SCRIPT_URL', {
        infer: true,
      }),
      cookieUrl: '/api/v1/spotplayer/cookie',
      deviceLimit: this.config.get('SPOTPLAYER_DEVICE_LIMIT', { infer: true }),
      webDeviceLimit: this.config.get('SPOTPLAYER_WEB_DEVICE_LIMIT', {
        infer: true,
      }),
      licenseDays: this.config.get('SPOTPLAYER_LICENSE_DAYS', { infer: true }),
    };
  }

  /* ============================== student player ============================== */

  /**
   * Authorizes a student for a single lesson and returns everything the
   * official SpotPlayer web player needs. The enrollment entitlement is
   * checked here (server-side); a license is issued lazily on first access
   * and reused afterwards. No key is ever returned without an entitlement.
   */
  async getPlayerAccess(
    userId: string,
    courseSlugOrId: string,
    lessonId: string,
  ) {
    const course = await this.prisma.course.findFirst({
      where: {
        status: CourseStatus.PUBLISHED,
        OR: [{ id: courseSlugOrId }, { slug: courseSlugOrId }],
      },
      select: {
        id: true,
        slug: true,
        title: true,
        spotplayerCourseId: true,
      },
    });
    if (!course) throw new NotFoundException('Course not found.');

    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, courseId: course.id },
      select: {
        id: true,
        title: true,
        isFreePreview: true,
        spotplayerLessonKey: true,
      },
    });
    if (!lesson) throw new NotFoundException('Lesson not found.');

    const enrollment = await this.findActiveEnrollment(userId, course.id);
    const allowed = Boolean(enrollment) || lesson.isFreePreview;
    if (!allowed) {
      throw new ForbiddenException(
        'برای تماشای این درس باید در دوره ثبت‌نام کنی.',
      );
    }

    if (!lesson.spotplayerLessonKey) {
      throw new ConflictException(
        'برای این درس هنوز ویدیویی در اسپات‌پلیر تنظیم نشده است.',
      );
    }

    if (!this.client.isConfigured()) {
      throw new ServiceUnavailableException(
        'پخش‌کنندهٔ ویدیو هنوز پیکربندی نشده است؛ به‌زودی فعال می‌شود.',
      );
    }

    if (!course.spotplayerCourseId) {
      throw new ConflictException(
        'شناسهٔ این دوره در اسپات‌پلیر تنظیم نشده است؛ با پشتیبانی تماس بگیر.',
      );
    }

    const license = await this.resolveLicense({
      userId,
      courseId: course.id,
      spotplayerCourseId: course.spotplayerCourseId,
      enrollmentId: enrollment?.id ?? null,
    });

    const key = this.decryptLicenseKey(license);

    return {
      lessonId: lesson.id,
      courseId: course.id,
      courseSlug: course.slug,
      title: lesson.title,
      spotplayerCourseId: course.spotplayerCourseId,
      spotplayerItemId: lesson.spotplayerLessonKey,
      licenseKey: key,
      expiresAt: license.expiresAt,
      status: license.status,
      player: {
        scriptUrl: this.config.get('SPOTPLAYER_WEB_SCRIPT_URL', {
          infer: true,
        }),
        cookieUrl: '/api/v1/spotplayer/cookie',
        sidePanel: false,
      },
    };
  }

  /**
   * Best-effort license issuance for a freshly granted entitlement (free
   * enrollment, verified payment). Never throws — entitlement itself is
   * already persisted, and the player endpoint will retry lazily.
   */
  async ensureLicenseForEnrollment(
    userId: string,
    courseId: string,
  ): Promise<{ issued: boolean; reason?: string }> {
    if (!this.client.isConfigured()) {
      return { issued: false, reason: 'spotplayer_disabled' };
    }
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, spotplayerCourseId: true },
    });
    if (!course?.spotplayerCourseId) {
      return { issued: false, reason: 'course_not_linked' };
    }
    const enrollment = await this.findActiveEnrollment(userId, courseId);
    try {
      await this.resolveLicense({
        userId,
        courseId,
        spotplayerCourseId: course.spotplayerCourseId,
        enrollmentId: enrollment?.id ?? null,
      });
      return { issued: true };
    } catch (error) {
      this.logger.warn(
        `License pre-issuance failed for user=${userId} course=${courseId}: ${this.safeError(error)}`,
      );
      return { issued: false, reason: 'spotplayer_error' };
    }
  }

  /* ============================== cookie sync ============================== */

  /**
   * Mirrors the official `/spotx` cookie-sync flow: forwards the browser's
   * `X` cookie to app.spotplayer.ir and returns the refreshed value. The
   * cookie is an opaque session token for the player — no user data is
   * involved and nothing is stored server-side.
   */
  async refreshCookie(
    currentCookie: string | undefined,
    force: boolean,
  ): Promise<string | null> {
    if (!this.client.isEnabled()) return null;
    if (!force && currentCookie && isCookieFresh(currentCookie)) {
      return currentCookie;
    }
    const appUrl = this.config.get('SPOTPLAYER_WEB_APP_URL', { infer: true });
    try {
      const response = await fetch(appUrl, {
        method: 'HEAD',
        headers: { cookie: `X=${currentCookie ?? ''}` },
        redirect: 'manual',
        signal: AbortSignal.timeout(COOKIE_SYNC_TIMEOUT_MS),
      });
      const setCookies =
        typeof response.headers.getSetCookie === 'function'
          ? response.headers.getSetCookie()
          : [response.headers.get('set-cookie') ?? ''];
      const match = setCookies.join('').match(COOKIE_VALUE_PATTERN);
      return match ? match[1] : null;
    } catch (error) {
      this.logger.warn(`SpotPlayer cookie sync failed: ${this.safeError(error)}`);
      return null;
    }
  }

  /* ============================== admin ============================== */

  async listAdminLicenses(query: QueryLicensesDto) {
    const options = pageOptions(query.page, query.limit);
    const where: Prisma.SpotPlayerLicenseWhereInput = {};
    if (
      query.status &&
      Object.values(SpotPlayerLicenseStatus).includes(
        query.status as SpotPlayerLicenseStatus,
      )
    ) {
      where.status = query.status as SpotPlayerLicenseStatus;
    }
    if (query.courseId) where.courseId = query.courseId;
    if (query.userId) where.userId = query.userId;
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { user: { phone: { contains: search } } },
        { user: { firstName: { contains: search, mode: 'insensitive' } } },
        { user: { lastName: { contains: search, mode: 'insensitive' } } },
        { user: { email: { contains: search, mode: 'insensitive' } } },
        { course: { title: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.spotPlayerLicense.count({ where }),
      this.prisma.spotPlayerLicense.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phone: true,
              email: true,
            },
          },
          course: { select: { id: true, title: true, slug: true } },
        },
      }),
    ]);
    return paginate(
      items.map((item) => this.serializeLicense(item)),
      total,
      options,
    );
  }

  async getAdminLicense(id: string) {
    const license = await this.prisma.spotPlayerLicense.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            email: true,
          },
        },
        course: { select: { id: true, title: true, slug: true } },
      },
    });
    if (!license) throw new NotFoundException('License not found.');
    return this.serializeLicense(license);
  }

  async revokeLicense(id: string, actorId: string) {
    const license = await this.prisma.spotPlayerLicense.findUnique({
      where: { id },
    });
    if (!license) throw new NotFoundException('License not found.');
    if (license.status === SpotPlayerLicenseStatus.REVOKED) {
      return this.serializeLicense(license);
    }

    if (this.client.isConfigured() && license.spotplayerLicenseId) {
      try {
        await this.revokeRemoteLicense(license.spotplayerLicenseId, license.spotplayerCourseId);
      } catch (error) {
        this.logger.error(
          `SpotPlayer revoke failed for license=${id}: ${this.safeError(error)}`,
        );
        throw new BadGatewayException(
          'لغو لایسنس در اسپات‌پلیر انجام نشد؛ دوباره تلاش کن.',
        );
      }
    }

    const updated = await this.prisma.spotPlayerLicense.update({
      where: { id },
      data: {
        status: SpotPlayerLicenseStatus.REVOKED,
        revokedAt: new Date(),
        lastCheckedAt: new Date(),
        ...(license.spotplayerLicenseId && this.client.isConfigured()
          ? { remoteRevokedAt: new Date() }
          : {}),
      },
    });
    await this.audit.record('spotplayer.license_revoked', {
      userId: actorId,
      entityType: 'spotplayer_license',
      entityId: id,
      metadata: { studentId: license.userId, courseId: license.courseId },
    });
    return this.serializeLicense(updated);
  }

  /**
   * SpotPlayer-side revocation for a license that is no longer active
   * locally (REVOKED by refund/enrollment removal, or EXPIRED by the
   * maintenance sweep). Never throws — a provider outage must not block the
   * business operation — but records the failure on the row (`errorMessage`)
   * so the sweep and administrators can retry it.
   */
  async revokeRemote(licenseId: string): Promise<boolean> {
    const license = await this.prisma.spotPlayerLicense.findUnique({
      where: { id: licenseId },
    });
    if (!license) return false;
    if (
      license.status !== SpotPlayerLicenseStatus.REVOKED &&
      license.status !== SpotPlayerLicenseStatus.EXPIRED
    ) {
      return false;
    }
    if (license.remoteRevokedAt) return true; // already done on an earlier pass
    if (!this.client.isConfigured() || !license.spotplayerLicenseId) {
      return true; // nothing to revoke remotely
    }
    try {
      await this.revokeRemoteLicense(
        license.spotplayerLicenseId,
        license.spotplayerCourseId,
      );
      await this.prisma.spotPlayerLicense.update({
        where: { id: license.id },
        data: { remoteRevokedAt: new Date(), errorMessage: null, lastCheckedAt: new Date() },
      });
      return true;
    } catch (error) {
      const message = this.safeError(error);
      this.logger.warn(
        `SpotPlayer remote revoke pending for license=${license.id}: ${message}`,
      );
      await this.prisma.spotPlayerLicense.update({
        where: { id: license.id },
        data: {
          errorMessage: `remote_revoke_pending: ${message}`.slice(0, 500),
          lastCheckedAt: new Date(),
        },
      });
      return false;
    }
  }

  /**
   * Zeroes every per-platform device slot on the SpotPlayer license and
   * clears its content limit, so the key stops working in all SpotPlayer
   * apps. `p0` (the "all devices" total) is deliberately NOT sent: the
   * documented range for p0 is 1–99, so 0 would be rejected, whereas
   * p1–p6 accept 0. Partial updates only touch the fields present.
   */
  private async revokeRemoteLicense(
    spotplayerLicenseId: string,
    spotplayerCourseId: string,
  ): Promise<void> {
    await this.client.updateLicense(spotplayerLicenseId, {
      device: { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, p6: 0 },
      data: { limit: { [spotplayerCourseId]: '' } },
    });
  }

  async recheckLicense(id: string, actorId: string) {
    const license = await this.prisma.spotPlayerLicense.findUnique({
      where: { id },
    });
    if (!license) throw new NotFoundException('License not found.');

    let status = license.status;
    let errorMessage = license.errorMessage;

    if (
      status === SpotPlayerLicenseStatus.ACTIVE &&
      license.expiresAt &&
      license.expiresAt.getTime() < Date.now()
    ) {
      status = SpotPlayerLicenseStatus.EXPIRED;
    }

    if (this.client.isConfigured() && license.spotplayerCourseId) {
      try {
        await this.client.getCourse(license.spotplayerCourseId);
        errorMessage = null;
      } catch (error) {
        errorMessage = this.safeError(error);
      }
    }

    const updated = await this.prisma.spotPlayerLicense.update({
      where: { id },
      data: { status, errorMessage, lastCheckedAt: new Date() },
    });
    await this.audit.record('spotplayer.license_rechecked', {
      userId: actorId,
      entityType: 'spotplayer_license',
      entityId: id,
      metadata: { status },
    });
    return this.serializeLicense(updated);
  }

  /**
   * Confirms that a SpotPlayer course id exists in the configured account.
   * Used by administrators while wiring a course to SpotPlayer.
   */
  async verifyCourse(courseId: string, actorId: string) {
    if (!this.client.isConfigured()) {
      throw new ServiceUnavailableException(
        'اتصال اسپات‌پلیر پیکربندی نشده است.',
      );
    }
    try {
      const course = await this.client.getCourse(courseId);
      await this.audit.record('spotplayer.course_verified', {
        userId: actorId,
        entityType: 'course',
        entityId: courseId,
      });
      return { ok: true, spotplayerCourseId: courseId, name: course.name ?? null };
    } catch (error) {
      throw new BadGatewayException(
        `شناسهٔ دوره در اسپات‌پلیر پیدا نشد یا قابل بررسی نیست (${this.safeError(error)}).`,
      );
    }
  }

  /* ============================== internals ============================== */

  private async resolveLicense(input: {
    userId: string;
    courseId: string;
    spotplayerCourseId: string;
    enrollmentId: string | null;
  }): Promise<LicenseRow> {
    const existing = await this.prisma.spotPlayerLicense.findUnique({
      where: {
        userId_courseId: { userId: input.userId, courseId: input.courseId },
      },
    });

    if (existing) {
      if (existing.status === SpotPlayerLicenseStatus.REVOKED) {
        throw new ForbiddenException('لایسنس ویدیوی تو لغو شده است.');
      }
      if (
        existing.status === SpotPlayerLicenseStatus.EXPIRED ||
        (existing.expiresAt && existing.expiresAt.getTime() < Date.now())
      ) {
        if (existing.status !== SpotPlayerLicenseStatus.EXPIRED) {
          await this.prisma.spotPlayerLicense.update({
            where: { id: existing.id },
            data: { status: SpotPlayerLicenseStatus.EXPIRED },
          });
        }
        throw new ForbiddenException(
          'مدت اعتبار لایسنس ویدیوی تو به پایان رسیده است؛ برای تمدید با پشتیبانی تماس بگیر.',
        );
      }
      if (
        existing.status === SpotPlayerLicenseStatus.ACTIVE &&
        existing.licenseKeyEnc
      ) {
        return existing;
      }
      // FAILED or missing key → fall through and re-issue.
    }

    return this.issueLicense(input, existing?.id);
  }

  private async issueLicense(
    input: {
      userId: string;
      courseId: string;
      spotplayerCourseId: string;
      enrollmentId: string | null;
    },
    existingId?: string,
  ): Promise<LicenseRow> {
    const user = await this.prisma.user.findUnique({
      where: { id: input.userId },
      select: {
        id: true,
        phone: true,
        email: true,
        firstName: true,
        lastName: true,
      },
    });
    if (!user) throw new NotFoundException('User not found.');

    const appSecret = this.config.get('APP_SECRET', { infer: true });
    const deviceLimit = this.config.get('SPOTPLAYER_DEVICE_LIMIT', {
      infer: true,
    });
    const webLimit = this.config.get('SPOTPLAYER_WEB_DEVICE_LIMIT', {
      infer: true,
    });
    const appLimit = this.config.get('SPOTPLAYER_APP_DEVICE_LIMIT', {
      infer: true,
    });
    const licenseDays = this.config.get('SPOTPLAYER_LICENSE_DAYS', {
      infer: true,
    });
    const expiresAt =
      licenseDays > 0
        ? new Date(Date.now() + licenseDays * 24 * 60 * 60 * 1000)
        : null;

    try {
      const created = await this.client.createLicense({
        test: this.config.get('SPOTPLAYER_TEST_LICENSE', { infer: true }),
        course: [input.spotplayerCourseId],
        offline: this.config.get('SPOTPLAYER_OFFLINE', { infer: true }),
        name: user.phone ?? user.email ?? user.id,
        payload: input.enrollmentId ?? user.id,
        data: { limit: { [input.spotplayerCourseId]: '0-' } },
        watermark: {
          position: this.config.get('SPOTPLAYER_WATERMARK_POSITION', {
            infer: true,
          }),
          reposition: this.config.get('SPOTPLAYER_WATERMARK_REPOSITION', {
            infer: true,
          }),
          margin: this.config.get('SPOTPLAYER_WATERMARK_MARGIN', {
            infer: true,
          }),
          texts: [{ text: this.watermarkText(user), repeat: 10, size: 50 }],
        },
        device: {
          p0: deviceLimit,
          p1: appLimit,
          p2: appLimit,
          p3: appLimit,
          p4: appLimit,
          p5: appLimit,
          p6: webLimit,
        },
      });

      if (!created?._id || !created?.key) {
        throw new SpotplayerApiError(
          'INVALID_RESPONSE',
          'SpotPlayer did not return a license key.',
        );
      }

      const data = {
        spotplayerCourseId: input.spotplayerCourseId,
        spotplayerLicenseId: created._id,
        licenseKeyEnc: encryptSecret(appSecret, created.key).ciphertext,
        licenseUrl: created.url ?? null,
        status: SpotPlayerLicenseStatus.ACTIVE,
        deviceLimit,
        expiresAt,
        lastCheckedAt: new Date(),
        errorMessage: null,
      };

      const license = existingId
        ? await this.prisma.spotPlayerLicense.update({
            where: { id: existingId },
            data,
          })
        : await this.prisma.spotPlayerLicense.create({
            data: {
              ...data,
              userId: input.userId,
              courseId: input.courseId,
            },
          });

      await this.audit.record('spotplayer.license_issued', {
        userId: input.userId,
        entityType: 'spotplayer_license',
        entityId: license.id,
        metadata: { courseId: input.courseId },
      });
      return license;
    } catch (error) {
      const message = this.safeError(error);
      this.logger.error(
        `SpotPlayer license issuance failed for user=${input.userId} course=${input.courseId}: ${message}`,
      );
      const failedData = {
        spotplayerCourseId: input.spotplayerCourseId,
        status: SpotPlayerLicenseStatus.FAILED,
        errorMessage: message.slice(0, 500),
        lastCheckedAt: new Date(),
      };
      if (existingId) {
        await this.prisma.spotPlayerLicense.update({
          where: { id: existingId },
          data: failedData,
        });
      } else {
        await this.prisma.spotPlayerLicense
          .create({
            data: {
              ...failedData,
              userId: input.userId,
              courseId: input.courseId,
            },
          })
          .catch(() => undefined);
      }
      throw new BadGatewayException(
        'در حال حاضر امکان صدور لایسنس ویدیو وجود ندارد؛ کمی بعد دوباره تلاش کن.',
      );
    }
  }

  private decryptLicenseKey(license: LicenseRow): string {
    if (!license.licenseKeyEnc) {
      throw new ServiceUnavailableException(
        'لایسنس ویدیوی تو در دسترس نیست؛ دوباره تلاش کن.',
      );
    }
    const appSecret = this.config.get('APP_SECRET', { infer: true });
    try {
      return decryptSecret(appSecret, license.licenseKeyEnc).plaintext;
    } catch {
      throw new ServiceUnavailableException(
        'لایسنس ویدیوی تو قابل بازیابی نیست؛ با پشتیبانی تماس بگیر.',
      );
    }
  }

  private watermarkText(user: {
    id: string;
    phone: string | null;
    email: string | null;
    firstName: string | null;
    lastName: string | null;
  }): string {
    const template = this.config.get('SPOTPLAYER_WATERMARK_TEMPLATE', {
      infer: true,
    });
    const name = [user.firstName, user.lastName].filter(Boolean).join(' ');
    const rendered = template
      .replaceAll('{phone}', user.phone ?? '')
      .replaceAll('{email}', user.email ?? '')
      .replaceAll('{name}', name)
      .replaceAll('{userId}', user.id)
      .trim();
    return rendered || user.phone || user.email || user.id;
  }

  private async findActiveEnrollment(userId: string, courseId: string) {
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (!enrollment) return null;
    if (enrollment.status !== EnrollmentStatus.ACTIVE) return null;
    if (enrollment.expiresAt && enrollment.expiresAt.getTime() < Date.now()) {
      await this.prisma.enrollment.update({
        where: { id: enrollment.id },
        data: { status: EnrollmentStatus.EXPIRED },
      });
      return null;
    }
    return enrollment;
  }

  private serializeLicense(
    license: LicenseRow & {
      user?: unknown;
      course?: unknown;
    },
  ) {
    return {
      id: license.id,
      userId: license.userId,
      courseId: license.courseId,
      spotplayerCourseId: license.spotplayerCourseId,
      spotplayerLicenseId: license.spotplayerLicenseId,
      status: license.status,
      deviceLimit: license.deviceLimit,
      expiresAt: license.expiresAt,
      lastCheckedAt: license.lastCheckedAt,
      revokedAt: license.revokedAt,
      errorMessage: license.errorMessage,
      createdAt: license.createdAt,
      updatedAt: license.updatedAt,
      ...(license.user ? { user: license.user } : {}),
      ...(license.course ? { course: license.course } : {}),
    };
  }

  private safeError(error: unknown): string {
    if (error instanceof SpotplayerApiError) {
      return `${error.code}: ${error.message}`;
    }
    if (error instanceof Error) return error.message;
    return String(error);
  }
}

/**
 * The SpotPlayer `X` cookie embeds an expiry timestamp in hex at chars
 * 24..36 (see https://spotplayer.ir/help/api). A cookie whose timestamp is
 * in the future is still valid and does not need a refresh round-trip.
 */
export function isCookieFresh(cookie: string, nowMs = Date.now()): boolean {
  if (!/^[a-f0-9]{108}$/.test(cookie)) return false;
  const expiry = Number.parseInt(cookie.slice(24, 36), 16);
  return Number.isFinite(expiry) && expiry > nowMs;
}
