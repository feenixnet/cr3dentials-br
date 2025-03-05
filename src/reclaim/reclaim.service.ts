/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-call */
import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { ReclaimProofRequest, verifyProof } from '@reclaimprotocol/js-sdk';
import { ReclaimConfig, ProviderConfig } from './reclaim.config';
import { GenerateConfigDto } from './dto/generate-config';
import { GenerateConfigResponse } from './reclaim.interface';
import { PrismaCacheProxy, ProxyMethods } from '../prisma-proxy/prisma.proxy';

@Injectable()
export class ReclaimService {
  private providerMap: Map<string, ProviderConfig>;
  private verificationStepProxy: ProxyMethods<'verificationStep'>;

  constructor(
    @Inject('RECLAIM_CONFIG')
    private readonly config: ReclaimConfig,
    private cacheProxy: PrismaCacheProxy,
  ) {
    // Create a map of provider configurations for easy lookup
    this.providerMap = new Map(
      Object.entries(config.providers).map(([providerId, provider]) => [
        providerId,
        provider,
      ]),
    );
    this.verificationStepProxy =
      this.cacheProxy.createProxy('verificationStep');
  }

  async generateConfig(
    dto: GenerateConfigDto,
  ): Promise<GenerateConfigResponse> {
    try {
      // Get provider configuration using the provider name

      const existingVerificationStep =
        await this.verificationStepProxy.findFirst({
          where: {
            id: dto.verificationStepId,
          },
        });

      if (!existingVerificationStep) {
        throw new NotFoundException(
          `Verification step ${dto.verificationStepId} not found`,
        );
      }

      const providerConfig = this.providerMap.get(dto.providerId);
      if (!providerConfig) {
        throw new NotFoundException(`Provider ${dto.providerId} not found`);
      }

      // Initialize ReclaimProofRequest with the provider ID from our config
      const reclaimProofRequest = await ReclaimProofRequest.init(
        this.config.appId,
        this.config.appSecret,
        providerConfig.providerId,
      );

      reclaimProofRequest.setAppCallbackUrl(
        dto.additionalParams?.callbackUrl,
        true,
      );

      // Add provider-specific parameters from our configuration
      if (providerConfig.additionalParams) {
        reclaimProofRequest.setParams(providerConfig.additionalParams);
      }

      const reclaimProofRequestConfig = reclaimProofRequest.toJsonString();

      return { reclaimProofRequestConfig };
    } catch (error) {
      throw new Error(`Failed to generate request config: ${error.message}`);
    }
  }

  async receiveProofs(proofData: string): Promise<boolean> {
    try {
      // Decode the urlencoded proof object
      const decodedBody = decodeURIComponent(proofData);
      const proof = JSON.parse(decodedBody);

      // Verify the proof
      const result = await verifyProof(proof);
      if (!result) {
        throw new Error('Invalid proofs data');
      }

      return result;
    } catch (error) {
      throw new Error(`Failed to verify proofs: ${error.message}`);
    }
  }

  getProviders() {
    return Array.from(this.providerMap.values());
  }
}
