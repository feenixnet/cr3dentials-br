export interface GenerateConfigDto {
  providerId: string; // Array of provider IDs to include in the request
  contextMessage?: string;
  additionalParams?: Record<string, any>;
}
