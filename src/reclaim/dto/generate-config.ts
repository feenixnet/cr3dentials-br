export interface GenerateConfigDto {
  providerId: string;
  contextMessage?: string;
  additionalParams?: Record<string, any>;
  callbackUrl?: string;
  redirectUrl?: string;
  verificationStepId?: string;
}
