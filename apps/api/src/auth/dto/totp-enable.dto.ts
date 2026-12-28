import { IsString, MaxLength, MinLength } from 'class-validator';

/** Confirms a pending TOTP enrollment by echoing a current code. */
export class TotpEnableDto {
  @IsString()
  @MinLength(4)
  @MaxLength(10)
  code!: string;
}
