import { registerAs } from '@nestjs/config';

export interface ReclaimProviderConfig {
  providerId: string;
  additionalParams?: Record<string, any>;
}

export interface ReclaimEnvironmentConfig {
  appId: string;
  appSecret: string;
  callbackUrl: string;
  providers: ReclaimProviderConfig[];
}

// Example provider configurations
const PROVIDER_CONFIGS: Record<string, ReclaimProviderConfig> = {
  'google-login': {
    providerId: 'google-login',
    additionalParams: {
      // Add Google-specific params if needed
    },
  },
  'github-login': {
    providerId: 'github-login',
    additionalParams: {
      // Add GitHub-specific params if needed
    },
  },
  'linkedin-login': {
    providerId: 'linkedin-login',
    additionalParams: {
      // Add LinkedIn-specific params if needed
    },
  },
};

export const reclaimConfig = registerAs(
  'reclaim',
  (): ReclaimEnvironmentConfig => {
    // Get provider IDs from environment variable
    const providerIds = process.env.RECLAIM_PROVIDER_IDS?.split(',') || [];

    // Validate required environment variables
    if (!process.env.RECLAIM_APP_ID) {
      throw new Error('RECLAIM_APP_ID is required');
    }
    if (!process.env.RECLAIM_APP_SECRET) {
      throw new Error('RECLAIM_APP_SECRET is required');
    }
    if (!process.env.RECLAIM_CALLBACK_URL) {
      throw new Error('RECLAIM_CALLBACK_URL is required');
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
      callbackUrl: process.env.RECLAIM_CALLBACK_URL,
      providers: providerIds.map((id) => PROVIDER_CONFIGS[id]),
    };
  },
);
