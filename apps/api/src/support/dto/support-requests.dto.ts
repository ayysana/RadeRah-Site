import { IsEmail, IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Max, Min, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { SupportRequestKind, SupportRequestStatus } from '../../generated/prisma/enums.js';

/** Trims pasted input (" name@example.com ") before validation. */
const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class CreateContactMessageDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @trim()
  name!: string;

  @IsOptional()
  @trim()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  @trim()
  phone?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(160)
  @trim()
  subject!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(4000)
  @trim()
  body!: string;

  /** Honeypot: must stay empty (bots fill every field). */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  company?: string;

  /** Present when the form was opened from a seminar page («درخواست شرکت»). */
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @trim()
  seminarTitle?: string;
}

/** Counselling booking request (signed-in student). No payment is taken here —
 *  the fee is settled after the team confirms the slot. */
export class CreateConsultationRequestDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  @trim()
  counselorId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @trim()
  counselorName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  @trim()
  fieldId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  @trim()
  grade!: string;

  /** Gregorian ISO date (yyyy-mm-dd) chosen in the date picker. */
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'تاریخ نامعتبر است.' })
  date!: string;

  @IsString()
  @Matches(/^\d{2}:\d{2}$/, { message: 'ساعت نامعتبر است.' })
  time!: string;

  @IsIn(['online', 'inperson'])
  format!: 'online' | 'inperson';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  /** Fee shown to the student at request time — informational only. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Transform(({ value }) => Number(value))
  quotedPrice?: number;
}

export class QuerySupportRequestsDto {
  @IsOptional()
  @IsIn(Object.values(SupportRequestStatus))
  status?: SupportRequestStatus;

  @IsOptional()
  @IsIn(Object.values(SupportRequestKind))
  kind?: SupportRequestKind;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Transform(({ value }) => Number(value))
  page?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Transform(({ value }) => Number(value))
  limit?: number;
}

export class UpdateSupportRequestDto {
  @IsIn(Object.values(SupportRequestStatus))
  status!: SupportRequestStatus;

  /** Answer shown to a signed-in student in the dashboard. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reply?: string;
}

/** Phase 14: a signed-in student opens a support ticket from the dashboard. */
export class CreateTicketDto {
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  @trim()
  subject!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(4000)
  @trim()
  body!: string;
}
