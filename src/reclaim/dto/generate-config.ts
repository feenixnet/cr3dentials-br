export interface GenerateConfigDto {
  providerId: string;
  contextMessage?: string;
  additionalParams?: Record<string, any>;
  verificationStepId?: string;
}
