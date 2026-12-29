import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsDateString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  CourseField,
  SeminarRegistrationStatus,
  SeminarStatus,
} from '../../generated/prisma/enums.js';

export class QuerySeminarsDto {
  @IsOptional()
  @IsString()
  field?: string;

  /** Also return seminars that have already started/ended (default: no). */
  @IsOptional()
  @IsString()
  includeEnded?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  limit?: number;
}

export class CreateSeminarDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  slug!: string;

  @IsEnum(CourseField)
  field!: CourseField;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  teacherName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  teacherBio?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  intro?: string;

  /** [{ t: heading, d: description }] — agenda items shown on the page. */
  @IsOptional()
  @IsArray()
  agenda?: Array<{ t: string; d: string }>;

  @IsDateString()
  startsAt!: string;

  @IsOptional()
  @IsDateString()
  endsAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(1440)
  durationMinutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  capacity?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  price?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  coverImageUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  joinUrl?: string;

  @IsOptional()
  @IsEnum(SeminarStatus)
  status?: SeminarStatus;
}

export class UpdateSeminarDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  slug?: string;

  @IsOptional()
  @IsEnum(CourseField)
  field?: CourseField;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  teacherName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  teacherBio?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  intro?: string;

  @IsOptional()
  @IsArray()
  agenda?: Array<{ t: string; d: string }>;

  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @IsOptional()
  @IsDateString()
  endsAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(1440)
  durationMinutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  capacity?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  price?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  coverImageUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  joinUrl?: string;

  @IsOptional()
  @IsEnum(SeminarStatus)
  status?: SeminarStatus;
}

export class QueryRegistrationsDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class UpdateRegistrationStatusDto {
  @IsEnum(SeminarRegistrationStatus)
  status!: SeminarRegistrationStatus;
}
