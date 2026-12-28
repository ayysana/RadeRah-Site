import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

/** Administrator MFA recovery: email + one unused recovery code. */
export class RecoverDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(200)
  password!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(40)
  recoveryCode!: string;
}
