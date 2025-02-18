/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-call */
import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { ReclaimProofRequest, verifyProof } from '@reclaimprotocol/js-sdk';
import { ReclaimConfig, ProviderConfig } from './reclaim.config';
import { GenerateConfigDto } from './dto/generate-config';
import { GenerateConfigResponse } from './reclaim.interface';

@Injectable()
export class ReclaimService {
  private providerMap: Map<string, ProviderConfig>;

  constructor(
    @Inject('RECLAIM_CONFIG')
    private readonly config: ReclaimConfig,
  ) {
    // Create a map of provider configurations for easy lookup
    this.providerMap = new Map(
      config.providers.map((provider) => [provider.providerId, provider]),
    );
  }

  async generateConfig(
    dto: GenerateConfigDto,
  ): Promise<GenerateConfigResponse> {
    try {
      // Get provider configuration using the provider name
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

      reclaimProofRequest.setAppCallbackUrl(this.config.callbackUrl);

      if (dto.contextMessage) {
        // reclaimProofRequest.addContext({
        //   message: dto.contextMessage,
        // });
      }

      // Add provider-specific parameters from our configuration
      if (providerConfig.additionalParams) {
        reclaimProofRequest.setParams(providerConfig.additionalParams);
      }

      // Add request-specific parameters if provided
      if (dto.additionalParams) {
        reclaimProofRequest.setParams(dto.additionalParams);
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
