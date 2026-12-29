import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { registerDecorator } from 'class-validator';
import { Role, UserStatus } from '../../generated/prisma/enums.js';

/* ------------------------------ users / students ------------------------------ */

export class QueryUsersDto {
  @IsOptional()
  @IsIn([Role.STUDENT, Role.EDITOR, Role.ADMIN, Role.SUPERADMIN])
  role?: Role;

  @IsOptional()
  @IsIn([UserStatus.ACTIVE, UserStatus.DISABLED])
  status?: UserStatus;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsIn(['newest', 'oldest', 'name'])
  sort?: 'newest' | 'oldest' | 'name';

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

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  lastName?: string;

  @IsOptional()
  @IsIn([UserStatus.ACTIVE, UserStatus.DISABLED])
  status?: UserStatus;
}

/* --------------------------------- staff --------------------------------- */

export class CreateStaffDto {
  @IsEmail()
  @MaxLength(160)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  firstName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  lastName?: string;

  @IsIn([Role.EDITOR, Role.ADMIN, Role.SUPERADMIN])
  role!: Role;
}

export class UpdateStaffDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  lastName?: string;

  @IsOptional()
  @IsIn([UserStatus.ACTIVE, UserStatus.DISABLED])
  status?: UserStatus;

  @IsOptional()
  @IsIn([Role.EDITOR, Role.ADMIN, Role.SUPERADMIN])
  role?: Role;
}

export class RotateStaffCredentialsDto {
  /** Issue a new temporary password (returned once). */
  @IsOptional()
  @IsBoolean()
  rotatePassword?: boolean;

  /** Issue a new TOTP secret + recovery codes (returned once). */
  @IsOptional()
  @IsBoolean()
  rotateTotp?: boolean;
}

/* -------------------------------- settings -------------------------------- */

/** Accepts exactly one JSON scalar (string | number | boolean). */
function IsScalar(): PropertyDecorator {
  return (object, propertyName) =>
    registerDecorator({
      name: 'isScalar',
      target: object.constructor,
      propertyName: String(propertyName),
      options: { message: 'value باید یک رشته، عدد یا مقدار درست/غلط باشد.' },
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean',
      },
    });
}

export class UpdateSettingDto {
  /** Validated against the setting's registry definition (type, range). */
  @IsScalar()
  value!: string | number | boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

/* ------------------------------- audit logs ------------------------------- */

export class QueryAuditLogsDto {
  /** Action or action prefix, e.g. `payment.` or `auth.login_admin`. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  action?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  entityType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  entityId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  userId?: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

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
