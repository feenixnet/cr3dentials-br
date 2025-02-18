export interface ProviderConfig {
  providerId: string;
  additionalParams?: Record<string, any>;
}

export interface ReclaimConfig {
  appId: string;
  appSecret: string;
  providers: ProviderConfig[];
  callbackUrl: string;
}
