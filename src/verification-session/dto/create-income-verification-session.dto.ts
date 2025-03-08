import {
  IsString,
  IsNumber,
  IsNotEmpty,
  IsDate,
  IsOptional,
} from 'class-validator';

export class CreateIncomeVerificationSessionDto {
  @IsNumber()
  @IsNotEmpty()
  requiredMonths: number;

  @IsNumber()
  @IsNotEmpty()
  minAmount: number;

  @IsDate()
  @IsNotEmpty()
  expiryDate: Date;

  @IsString()
  @IsOptional()
  instructions?: string;

  @IsString()
  @IsOptional()
  title: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  verifierFirstName?: string;

  @IsString()
  @IsOptional()
  verifierLastName?: string;

  @IsString()
  @IsOptional()
  verifierEmail?: string;
}
