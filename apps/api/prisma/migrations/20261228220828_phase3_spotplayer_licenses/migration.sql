-- CreateEnum
CREATE TYPE "SpotPlayerLicenseStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'REVOKED', 'FAILED');

-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "spotplayerCourseId" TEXT;

-- CreateTable
CREATE TABLE "spotplayer_licenses" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "spotplayerCourseId" TEXT NOT NULL,
    "spotplayerLicenseId" TEXT,
    "licenseKeyEnc" TEXT,
    "licenseUrl" TEXT,
    "status" "SpotPlayerLicenseStatus" NOT NULL DEFAULT 'ACTIVE',
    "deviceLimit" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "spotplayer_licenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "spotplayer_licenses_spotplayerLicenseId_key" ON "spotplayer_licenses"("spotplayerLicenseId");

-- CreateIndex
CREATE INDEX "spotplayer_licenses_courseId_status_idx" ON "spotplayer_licenses"("courseId", "status");

-- CreateIndex
CREATE INDEX "spotplayer_licenses_status_expiresAt_idx" ON "spotplayer_licenses"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "spotplayer_licenses_userId_courseId_key" ON "spotplayer_licenses"("userId", "courseId");

-- AddForeignKey
ALTER TABLE "spotplayer_licenses" ADD CONSTRAINT "spotplayer_licenses_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spotplayer_licenses" ADD CONSTRAINT "spotplayer_licenses_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
