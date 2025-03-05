import { registerAs } from '@nestjs/config';

export interface ReclaimProviderConfig {
  providerId: string;
  additionalParams?: Record<string, any>;
}

export interface ReclaimEnvironmentConfig {
  appId: string;
  appSecret: string;
  providers: Record<string, ReclaimProviderConfig>;
}

// Example provider configurations
const PROVIDER_CONFIGS: Record<string, ReclaimProviderConfig> = {
  'chase-bank-account': {
    providerId: 'c847dbbc-b76a-4d72-a404-0b332d42ee25',
    additionalParams: {
      // Add Google-specific params if needed
    },
  },
};
export const reclaimConfig = registerAs(
  'reclaim',
  (): ReclaimEnvironmentConfig => {
    // Get provider IDs from environment variable
    const providerIds = Object.keys(PROVIDER_CONFIGS);

    // Validate required environment variables
    if (!process.env.RECLAIM_APP_ID) {
      throw new Error('RECLAIM_APP_ID is required');
    }
    if (!process.env.RECLAIM_APP_SECRET) {
      throw new Error('RECLAIM_APP_SECRET is required');
    }

    if (providerIds.length === 0) {
      throw new Error('RECLAIM_PROVIDER_IDS is required');
    }

    // Validate provider IDs
    providerIds.forEach((providerId) => {
      if (!PROVIDER_CONFIGS[providerId]) {
        throw new Error(`Invalid provider ID: ${providerId}`);
      }
    });

    return {
      appId: process.env.RECLAIM_APP_ID,
      appSecret: process.env.RECLAIM_APP_SECRET,
      providers: PROVIDER_CONFIGS,
    };
  },
);
