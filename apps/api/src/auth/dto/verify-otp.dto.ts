import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Student OTP verification. `name` is optional and only consumed the
 * first time a phone number signs up (profile completion).
 */
export class VerifyOtpDto {
  @IsString()
  @MinLength(4)
  @MaxLength(32)
  phone!: string;

  @IsString()
  @MinLength(4)
  @MaxLength(8)
  code!: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;
}
