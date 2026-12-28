import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Administrator login. `totpCode` is required once TOTP is enabled; when
 * omitted (or wrong) the API responds 401 with mfaRequired so the UI can
 * prompt for it.
 */
export class AdminLoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(200)
  password!: string;

  @IsOptional()
  @IsString()
  @MinLength(4)
  @MaxLength(10)
  totpCode?: string;
}
