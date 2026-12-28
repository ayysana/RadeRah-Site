import { IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Student OTP request. `phone` may arrive in any Iranian shape (Persian
 * digits, +98 / 0098 / 09 / bare); normalization happens in the service.
 */
export class RequestOtpDto {
  @IsString()
  @MinLength(4)
  @MaxLength(32)
  phone!: string;
}
