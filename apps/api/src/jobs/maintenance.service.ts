import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { SpotplayerService } from '../spotplayer/spotplayer.service.js';
import {
  EnrollmentStatus,
  SpotPlayerLicenseStatus,
} from '../generated/prisma/enums.js';

export interface SweepResult {
  expiredEnrollments: number;
  expiredLicenses: number;
  revokedLicenses: number;
}

/**
 * Periodic consistency sweeps that complement the lazy checks on request:
 * - enrollments whose validity passed become EXPIRED;
 * - video licenses whose validity passed become EXPIRED and are revoked at
 *   SpotPlayer (documented API has no expiry field, see docs/spotplayer.md).
 */
@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly spotplayer: SpotplayerService,
  ) {}

  async sweep(): Promise<SweepResult> {
    const now = new Date();
    const enrollments = await this.prisma.enrollment.updateMany({
      where: { status: EnrollmentStatus.ACTIVE, expiresAt: { lt: now } },
      data: { status: EnrollmentStatus.EXPIRED },
    });

    const expired = await this.prisma.spotPlayerLicense.updateMany({
      where: { status: SpotPlayerLicenseStatus.ACTIVE, expiresAt: { lt: now } },
      data: { status: SpotPlayerLicenseStatus.EXPIRED, lastCheckedAt: now },
    });

    // Revoke at SpotPlayer every license that is no longer active locally,
    // still has a provider-side key and was not yet revoked there.
    const pending = await this.prisma.spotPlayerLicense.findMany({
      where: {
        spotplayerLicenseId: { not: null },
        remoteRevokedAt: null,
        status: { in: [SpotPlayerLicenseStatus.EXPIRED, SpotPlayerLicenseStatus.REVOKED] },
      },
      select: { id: true },
      take: 50,
    });
    let revoked = 0;
    for (const license of pending) {
      try {
        // Best-effort provider-side revocation; keeps the pending marker on failure.
        const ok = await this.spotplayer.revokeRemote(license.id);
        if (ok) revoked += 1;
      } catch (error) {
        this.logger.warn(`Remote revoke failed for license=${license.id}: ${String(error)}`);
      }
    }
    return {
      expiredEnrollments: enrollments.count,
      expiredLicenses: expired.count,
      revokedLicenses: revoked,
    };
  }
}
