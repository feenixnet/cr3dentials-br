export interface GenerateConfigDto {
  providerId: string;
  contextMessage?: string;
  additionalParams?: Record<string, any>;
  callbackUrl?: string;
  verificationStepId?: string;
}
