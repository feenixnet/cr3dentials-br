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
    providerId: '20d7ecdf-b8a6-4c53-879a-732c008ead0d',
    additionalParams: {
      // Add Google-specific params if needed
    },
  },
  'chase-income': {
    providerId: 'f8467b1e-ca81-48c1-8f70-1be517e8590a',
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
