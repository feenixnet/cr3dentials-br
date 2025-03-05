import {
  IsString,
  IsNumber,
  IsNotEmpty,
  IsDate,
  IsOptional,
} from 'class-validator';

export class CreateIncomeVerificationSessionDto {
  @IsString()
  @IsNotEmpty()
  bankName: string;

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
}
