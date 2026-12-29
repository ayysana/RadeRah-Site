import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { NotificationChannel, NotificationStatus } from '../../generated/prisma/enums.js';

export class QueryNotificationsDto {
  @IsOptional()
  @IsIn(Object.values(NotificationStatus))
  status?: NotificationStatus;

  @IsOptional()
  @IsIn(Object.values(NotificationChannel))
  channel?: NotificationChannel;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  templateKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  userId?: string;

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class UpdateTemplateDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class SendTestNotificationDto {
  /** Phone (SMS) or e-mail (EMAIL) to deliver the sample to. */
  @IsString()
  @MinLength(3)
  @MaxLength(320)
  to!: string;
}
