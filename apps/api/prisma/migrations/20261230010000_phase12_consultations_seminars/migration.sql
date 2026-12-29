-- Phase 12: consultation scheduling (consultants, slots, bookings) and
-- seminars with capacity-controlled registration.

-- CreateEnum
CREATE TYPE "ConsultationFormat" AS ENUM ('ONLINE', 'INPERSON');

-- CreateEnum
CREATE TYPE "ConsultationSlotStatus" AS ENUM ('OPEN', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ConsultationBookingStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELED', 'COMPLETED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "SeminarStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "SeminarRegistrationStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELED', 'ATTENDED');

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "consultationBookingId" TEXT,
ADD COLUMN     "seminarRegistrationId" TEXT;

-- CreateTable
CREATE TABLE "consultants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "field" "CourseField" NOT NULL,
    "rank" TEXT,
    "yearsOfExperience" INTEGER NOT NULL DEFAULT 0,
    "sessionsCount" INTEGER NOT NULL DEFAULT 0,
    "rating" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "price" INTEGER NOT NULL DEFAULT 0,
    "bio" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "avatarUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consultants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consultation_slots" (
    "id" TEXT NOT NULL,
    "consultantId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 60,
    "format" "ConsultationFormat" NOT NULL DEFAULT 'ONLINE',
    "capacity" INTEGER NOT NULL DEFAULT 1,
    "price" INTEGER NOT NULL DEFAULT 0,
    "status" "ConsultationSlotStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consultation_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consultation_bookings" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "status" "ConsultationBookingStatus" NOT NULL DEFAULT 'PENDING',
    "grade" TEXT,
    "note" TEXT,
    "canceledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consultation_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seminars" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "field" "CourseField" NOT NULL,
    "teacherName" TEXT NOT NULL,
    "teacherBio" TEXT,
    "intro" TEXT,
    "agenda" JSONB,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 90,
    "capacity" INTEGER NOT NULL DEFAULT 100,
    "price" INTEGER NOT NULL DEFAULT 0,
    "coverImageUrl" TEXT,
    "joinUrl" TEXT,
    "status" "SeminarStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seminars_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seminar_registrations" (
    "id" TEXT NOT NULL,
    "seminarId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "SeminarRegistrationStatus" NOT NULL DEFAULT 'PENDING',
    "canceledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seminar_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "consultants_field_isActive_idx" ON "consultants"("field", "isActive");

-- CreateIndex
CREATE INDEX "consultants_isActive_rating_idx" ON "consultants"("isActive", "rating");

-- CreateIndex
CREATE INDEX "consultation_slots_status_startsAt_idx" ON "consultation_slots"("status", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "consultation_slots_consultantId_startsAt_key" ON "consultation_slots"("consultantId", "startsAt");

-- CreateIndex
CREATE INDEX "consultation_bookings_status_idx" ON "consultation_bookings"("status");

-- CreateIndex
CREATE INDEX "consultation_bookings_userId_createdAt_idx" ON "consultation_bookings"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "consultation_bookings_userId_slotId_key" ON "consultation_bookings"("userId", "slotId");

-- CreateIndex
CREATE UNIQUE INDEX "seminars_slug_key" ON "seminars"("slug");

-- CreateIndex
CREATE INDEX "seminars_status_startsAt_idx" ON "seminars"("status", "startsAt");

-- CreateIndex
CREATE INDEX "seminar_registrations_status_idx" ON "seminar_registrations"("status");

-- CreateIndex
CREATE INDEX "seminar_registrations_userId_createdAt_idx" ON "seminar_registrations"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "seminar_registrations_seminarId_userId_key" ON "seminar_registrations"("seminarId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "order_items_seminarRegistrationId_key" ON "order_items"("seminarRegistrationId");

-- CreateIndex
CREATE UNIQUE INDEX "order_items_consultationBookingId_key" ON "order_items"("consultationBookingId");

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_seminarRegistrationId_fkey" FOREIGN KEY ("seminarRegistrationId") REFERENCES "seminar_registrations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_consultationBookingId_fkey" FOREIGN KEY ("consultationBookingId") REFERENCES "consultation_bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_slots" ADD CONSTRAINT "consultation_slots_consultantId_fkey" FOREIGN KEY ("consultantId") REFERENCES "consultants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_bookings" ADD CONSTRAINT "consultation_bookings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_bookings" ADD CONSTRAINT "consultation_bookings_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "consultation_slots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seminar_registrations" ADD CONSTRAINT "seminar_registrations_seminarId_fkey" FOREIGN KEY ("seminarId") REFERENCES "seminars"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seminar_registrations" ADD CONSTRAINT "seminar_registrations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
