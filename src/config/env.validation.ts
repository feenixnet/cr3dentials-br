import { plainToInstance } from 'class-transformer';
import { IsString, IsNotEmpty, validateSync } from 'class-validator';

export class EnvironmentVariables {
  @IsString()
  @IsNotEmpty()
  RECLAIM_APP_ID: string;

  @IsString()
  @IsNotEmpty()
  RECLAIM_APP_SECRET: string;

  @IsString()
  @IsNotEmpty()
  RECLAIM_CALLBACK_URL: string;

  @IsString()
  @IsNotEmpty()
  RECLAIM_PROVIDER_IDS: string;
}

export function validate(config: Record<string, unknown>) {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(errors.toString());
  }
  return validatedConfig;
}
