/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-call */
import {
  Injectable,
  Inject,
  NotFoundException,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import {
  Proof,
  ReclaimProofRequest,
  verifyProof,
} from '@reclaimprotocol/js-sdk';
import { ReclaimConfig, ProviderConfig } from './reclaim.config';
import { GenerateConfigDto } from './dto/generate-config';
import { GenerateConfigResponse } from './reclaim.interface';
import { PrismaCacheProxy, ProxyMethods } from '../prisma-proxy/prisma.proxy';

@Injectable()
export class ReclaimService {
  private readonly logger = new Logger(ReclaimService.name);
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

  async generateConfig(dto: GenerateConfigDto): Promise<string> {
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

      reclaimProofRequest.setAppCallbackUrl(dto?.callbackUrl!, true);
      console.log(dto.additionalParams);
      // Add provider-specific parameters from our configuration
      if (providerConfig.additionalParams) {
        reclaimProofRequest.setParams({
          ...dto.additionalParams,
        });
      }

      const reclaimProofRequestConfig = reclaimProofRequest.toJsonString();
      console.log('reclaimProofRequestConfig', reclaimProofRequestConfig);
      return reclaimProofRequestConfig;
    } catch (error) {
      console.log('error', error);
      throw new Error(`Failed to generate request config: ${error.message}`);
    }
  }

  async receiveProofs(proofData: Object): Promise<Proof> {
    try {
      const jsonKey = Object.keys(proofData)[0];
      let proof: Proof;
      try {
        proof = JSON.parse(jsonKey) as Proof;
      } catch (e) {
        this.logger.error('Failed to parse JSON key:', e);
        throw new BadRequestException('Invalid JSON format in callback data');
      }

      // Verify the proof
      const result = await verifyProof(proof);
      if (!result) {
        throw new Error('Invalid proofs data');
      }

      return proof;
    } catch (error) {
      throw new Error(`Failed to verify proofs: ${error.message}`);
    }
  }

  getProviders() {
    return Array.from(this.providerMap.values());
  }
}
