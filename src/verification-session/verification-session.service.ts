/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
// src/verification/verification.service.ts
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ReclaimService } from '../reclaim/reclaim.service';
import {
  SessionStatus,
  VerificationStepType,
  VerificationStepStatus,
  VerificationSession,
  VerificationStep,
  Prisma,
} from '@prisma/client';
import { PrismaService } from 'nestjs-prisma';
import { CacheService } from '../cache/cache.service';
import { PrismaCacheProxy, ProxyMethods } from '../prisma-proxy/prisma.proxy';
import { CreateIncomeVerificationSessionDto } from './dto/create-income-verification-session.dto';
import { ReclaimProofRequest } from '@reclaimprotocol/js-sdk';

@Injectable()
export class VerificationService {
  private readonly logger = new Logger(VerificationService.name);

  // Cache keys and TTLs
  private readonly SESSION_CACHE_KEY = 'verification_session:';
  private readonly SESSION_LIST_CACHE_KEY = 'verification_sessions:';
  private readonly STEP_CACHE_KEY = 'verification_step:';
  private readonly CACHE_TTL = 60 * 5 * 1000; // 5 minutes
  private readonly CALLBACK_PROCESS_LOCK = 'verification_callback_lock:';
  private readonly LOCK_TTL = 60 * 1000; // 1 minute

  private verificationStepProxy: ProxyMethods<'verificationStep'>;
  private verificationSessionProxy: ProxyMethods<'verificationSession'>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly reclaimService: ReclaimService,
    private readonly cacheManager: CacheService,
    private cacheProxy: PrismaCacheProxy,
  ) {
    this.verificationStepProxy =
      this.cacheProxy.createProxy('verificationStep');
    this.verificationSessionProxy = this.cacheProxy.createProxy(
      'verificationSession',
    );
  }

  /**
   * Start a new verification session
   */
  async createVerificationSession(
    requesterId: string,
    verifierId: string,
    params: CreateIncomeVerificationSessionDto,
  ) {
    try {
      const expiryDateTime = new Date(`${params.expiryDate}T23:59:59.999Z`);

      const session = await this.verificationSessionProxy.create({
        data: {
          status: SessionStatus.PENDING,
          expiresAt: expiryDateTime,
          title: params.title,
          description: params.description,
          requester: {
            connect: { id: requesterId },
          },
          ...(verifierId && {
            verifier: {
              connect: { id: verifierId },
            },
          }),
          requirements: JSON.stringify(params),
        },
      });
      // Create the account verification step first
      const accountStep = await this.verificationStepProxy.create({
        data: {
          stepType: VerificationStepType.BANK_ACCOUNT_OWNERSHIP,
          status: VerificationStepStatus.PENDING,
          parameters: JSON.stringify(params),
          verificationSessionId: session.id,
          order: 0,
          expiresAt: expiryDateTime,
        },
      });

      const incomeStep = await this.verificationStepProxy.create({
        data: {
          stepType: VerificationStepType.BANK_INCOME,
          status: VerificationStepStatus.PENDING,
          parameters: JSON.stringify(params),
          verificationSessionId: session.id,
          order: 1,
          expiresAt: expiryDateTime,
        },
      });

      this.logger.log(
        `Created new verification session ${session.id} for prover ${requesterId}`,
      );
      return {
        ...session,
        accountStep,
        incomeStep,
      };
    } catch (error) {
      this.logger.error(
        `Failed to create verification session: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Get a session by ID with caching
   */
  async getSessionById(sessionId: string): Promise<VerificationSession> {
    const foundSession = await this.verificationSessionProxy.findUnique({
      where: { id: sessionId },
      include: {
        verificationSteps: true,
        requester: {
          select: {
            id: true,
            walletAddress: true,
            email: true,
          },
        },
        verifier: {
          select: {
            id: true,
            walletAddress: true,
            businessName: true,
            email: true,
          },
        },
      },
    });
    if (!foundSession) {
      throw new NotFoundException(
        `Verification session not found: ${sessionId}`,
      );
    }

    return foundSession;
  }

  /**
   * Get a verification step by ID with caching
   */
  async getVerificationStepById(stepId: string): Promise<VerificationStep> {
    const step = await this.verificationStepProxy.findUnique({
      where: { id: stepId },
    });

    if (!step) {
      throw new NotFoundException(`Verification step not found: ${stepId}`);
    }

    return step;
  }

  /**
   * Get all sessions for a prover with caching
   */
  async getSessionsByRequesterId(
    requesterId: string,
    status?: SessionStatus,
  ): Promise<VerificationSession[]> {
    const sessions = await this.verificationSessionProxy.findMany({
      where: {
        requesterId,
        ...(status && { status }),
      },
      include: {
        requester: {
          select: {
            id: true,
            walletAddress: true,
            email: true,
          },
        },
        verifier: {
          select: {
            id: true,
            walletAddress: true,
            email: true,
            businessName: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return sessions;
  }

  /**
   * Get all sessions for a verifier with caching
   */
  async getSessionsByVerifierId(
    verifierId: string,
    status?: SessionStatus,
  ): Promise<VerificationSession[]> {
    const sessions = await this.verificationSessionProxy.findMany({
      where: {
        verifierId,
        ...(status && { status }),
      },
      include: {
        verificationSteps: true,
        requester: {
          select: {
            id: true,
            walletAddress: true,
            email: true,
          },
        },
        verifier: {
          select: {
            id: true,
            walletAddress: true,
            businessName: true,
            email: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return sessions;
  }

  /**
   * Initiate the account verification step
   */
  async initiateAccountVerification(stepId: string) {
    try {
      const step = await this.getVerificationStepById(stepId);

      if (step.status !== VerificationStepStatus.PENDING) {
        return step;
      }

      // Generate Reclaim URL for account verification
      const callbackUrl = `${process.env.APP_URL}/api/verification/callback/${step.id}`;

      // Use reclaim service to generate request config
      const reclaimConfig = await this.reclaimService.generateConfig({
        providerId: 'chase-bank-account',
        contextMessage: 'Please verify your bank account ownership',
        additionalParams: {
          callbackUrl,
          stepId,
        },
        verificationStepId: stepId,
      });
      const reclaimProofRequest = await ReclaimProofRequest.fromJsonString(
        reclaimConfig.reclaimProofRequestConfig,
      );
      const requestUrl = await reclaimProofRequest.getRequestUrl();

      // Update the verification step
      const updatedStep = await this.verificationStepProxy.update({
        where: { id: stepId },
        data: {
          status: VerificationStepStatus.INITIATED,
          reclaimUrl: requestUrl,
          reclaimCallback: callbackUrl,
        },
      });

      return updatedStep;
    } catch (error) {
      this.logger.error(
        `Failed to initiate account verification: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Process account verification callback with lock to prevent duplicate processing
   */
  async processAccountVerificationCallback(stepId: string, callbackData: any) {
    const lockKey = `${this.CALLBACK_PROCESS_LOCK}${stepId}`;

    // Try to acquire a lock to prevent duplicate processing
    const existingLock = (await this.cacheManager.get(lockKey)) as boolean;
    if (existingLock) {
      this.logger.warn(
        `Callback for step ${stepId} is already being processed`,
      );
      return { status: 'processing' };
    }

    try {
      // Set lock
      await this.cacheManager.set(lockKey, true, this.LOCK_TTL);

      const step = await this.getVerificationStepById(stepId);

      if (!step) {
        throw new NotFoundException(`Verification step not found: ${stepId}`);
      }

      const session = await this.verificationSessionProxy.findUnique({
        where: { id: step.verificationSessionId },
        include: { requester: true },
      });

      if (!session) {
        throw new NotFoundException(`Session not found for step: ${stepId}`);
      }

      // Store callback data
      await this.prisma.reclaimCallback.create({
        data: {
          sessionId: session.id,
          status: callbackData.status || 'unknown',
          callbackData,
        },
      });

      // Verify the proof with reclaim service
      let isVerified = false;
      try {
        isVerified = await this.reclaimService.receiveProofs(
          callbackData.proofData,
        );
      } catch (error) {
        this.logger.error(`Failed to verify reclaim proof: ${error.message}`);
        isVerified = false;
      }

      if (isVerified) {
        // Update step status
        await this.verificationStepProxy.update({
          where: { id: stepId },
          data: {
            status: VerificationStepStatus.VERIFIED,
            callbackData,
            proofData: callbackData.proofData || null,
          },
        });
      } else {
        // Update step status
        await this.verificationStepProxy.update({
          where: { id: stepId },
          data: {
            status: VerificationStepStatus.FAILED,
            callbackData,
            proofData: callbackData.proofData || null,
          },
        });

        // Update session status
        await this.verificationSessionProxy.update({
          where: { id: session.id },
          data: { status: SessionStatus.FAILED },
        });
      }

      // Invalidate caches
      await this.invalidateSessionCache(session.id);
      await this.clearSessionListCache(session.requesterId);
      if (session.verifierId) {
        await this.clearSessionListCache(session.verifierId);
      }
      await this.cacheManager.del(`${this.STEP_CACHE_KEY}${stepId}`);

      return {
        success: isVerified,
        sessionId: session.id,
        stepId,
        status: isVerified
          ? VerificationStepStatus.VERIFIED
          : VerificationStepStatus.FAILED,
      };
    } catch (error) {
      this.logger.error(
        `Failed to process account verification callback: ${error.message}`,
        error.stack,
      );
      throw error;
    } finally {
      // Release lock
      await this.cacheManager.del(lockKey);
    }
  }

  /**
   * Initiate the income verification step
   */
  async initiateIncomeVerification(stepId: string) {
    try {
      const step = await this.getVerificationStepById(stepId);

      const session = await this.getSessionById(step.verificationSessionId);

      // Find all steps for this session and sort by order
      const allSteps = (
        (session as any).verificationSteps as VerificationStep[]
      ).sort((a, b) => a.order - b.order);

      // Find the current step's index
      const currentStepIndex = allSteps.findIndex((s) => s.id === stepId);

      // Check if all previous steps are verified
      for (let i = 0; i < currentStepIndex; i++) {
        if (allSteps[i].status !== VerificationStepStatus.VERIFIED) {
          throw new BadRequestException(
            `Previous step ${allSteps[i].stepType} must be completed first`,
          );
        }
      }

      if (step.status !== VerificationStepStatus.VERIFIED) {
        throw new BadRequestException(
          `Account verification must be completed first: ${stepId}`,
        );
      }

      if (step.stepType !== VerificationStepType.BANK_INCOME) {
        throw new BadRequestException(
          `Step is not an income verification step: ${stepId}`,
        );
      }

      await this.verificationStepProxy.update({
        where: { id: stepId },
        data: {
          status: VerificationStepStatus.INITIATED,
        },
      });

      // Generate Reclaim URL for income verification
      const callbackUrl = `${process.env.APP_URL}/api/verification/callback/${stepId}`;

      // Use reclaim service to generate request config
      const reclaimConfig = await this.reclaimService.generateConfig({
        providerId: 'income-verification', // This should match your Reclaim provider ID
        contextMessage: 'Please verify your monthly income',
        additionalParams: {
          callbackUrl,
          stepId,
        },
        verificationStepId: stepId,
      });

      // Update the verification step with the URL
      await this.verificationStepProxy.update({
        where: { id: stepId },
        data: {
          status: VerificationStepStatus.INITIATED,
          reclaimUrl: reclaimConfig.reclaimProofRequestConfig,
          reclaimCallback: callbackUrl,
        },
      });

      return {
        sessionId: session.id,
        stepId,
        stepType: VerificationStepType.BANK_INCOME,
        reclaimConfig: reclaimConfig.reclaimProofRequestConfig,
      };
    } catch (error) {
      this.logger.error(
        `Failed to initiate income verification: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Process income verification callback with lock to prevent duplicate processing
   */
  async processIncomeVerificationCallback(stepId: string, callbackData: any) {
    // const lockKey = `${this.CALLBACK_PROCESS_LOCK}${stepId}`;
    // // Try to acquire a lock to prevent duplicate processing
    // const existingLock = await this.cacheManager.get(lockKey);
    // if (existingLock) {
    //   this.logger.warn(
    //     `Callback for step ${stepId} is already being processed`,
    //   );
    //   return { status: 'processing' };
    // }
    // try {
    //   // Set lock
    //   await this.cacheManager.set(lockKey, true, this.LOCK_TTL);
    //   const step = await this.getVerificationStepById(stepId);
    //   if (!step) {
    //     throw new NotFoundException(`Verification step not found: ${stepId}`);
    //   }
    //   const session = await this.verificationSessionProxy.findUnique({
    //     where: { incomeStepId: stepId },
    //     include: { requester: true, accountStep: true },
    //   });
    //   if (!session) {
    //     throw new NotFoundException(`Session not found for step: ${stepId}`);
    //   }
    //   // Store callback data
    //   await this.prisma.reclaimCallback.create({
    //     data: {
    //       sessionId: session.id,
    //       status: callbackData.status || 'unknown',
    //       callbackData,
    //     },
    //   });
    //   // Verify the proof with reclaim service
    //   let isVerified = false;
    //   try {
    //     isVerified = await this.reclaimService.receiveProofs(
    //       callbackData.proofData,
    //     );
    //   } catch (error) {
    //     this.logger.error(`Failed to verify reclaim proof: ${error.message}`);
    //     isVerified = false;
    //   }
    //   // Extract income verification data
    //   const {
    //     bankName,
    //     monthlyIncome,
    //     februaryVerified,
    //     marchVerified,
    //     aprilVerified,
    //     februaryBalance,
    //     marchBalance,
    //     aprilBalance,
    //   } = this.extractIncomeData(callbackData);
    //   // Check if income requirements are met
    //   const meetsRequirements =
    //     isVerified &&
    //     this.checkIncomeRequirements(step, monthlyIncome, [
    //       februaryVerified,
    //       marchVerified,
    //       aprilVerified,
    //     ]);
    //   if (meetsRequirements) {
    //     // Update step status and data
    //     await this.verificationStepProxy.update({
    //       where: { id: stepId },
    //       data: {
    //         status: VerificationStepStatus.VERIFIED,
    //         callbackData,
    //         bankName,
    //         monthlyIncome,
    //         februaryVerified,
    //         marchVerified,
    //         aprilVerified,
    //         februaryBalance,
    //         marchBalance,
    //         aprilBalance,
    //         proofData: callbackData.proofData || null,
    //       },
    //     });
    //     // Update session status
    //     await this.verificationSessionProxy.update({
    //       where: { id: session.id },
    //       data: { status: SessionStatus.COMPLETED },
    //     });
    //   } else {
    //     // Update step status with failure
    //     await this.verificationStepProxy.update({
    //       where: { id: stepId },
    //       data: {
    //         status: VerificationStepStatus.FAILED,
    //         callbackData,
    //         bankName,
    //         monthlyIncome,
    //         februaryVerified,
    //         marchVerified,
    //         aprilVerified,
    //         februaryBalance,
    //         marchBalance,
    //         aprilBalance,
    //         proofData: callbackData.proofData || null,
    //       },
    //     });
    //   }
    // Invalidate caches
    //   await this.invalidateSessionCache(session.id);
    //   await this.clearSessionListCache(session.proverId);
    //   if (session.verifierId) {
    //     await this.clearSessionListCache(session.verifierId);
    //   }
    //   await this.cacheManager.del(`${this.STEP_CACHE_KEY}${stepId}`);
    //   return {
    //     success: meetsRequirements,
    //     sessionId: session.id,
    //     stepId,
    //     meetsRequirements,
    //     status: meetsRequirements
    //       ? VerificationStepStatus.VERIFIED
    //       : VerificationStepStatus.FAILED,
    //   };
    // } catch (error) {
    //   this.logger.error(
    //     `Failed to process income verification callback: ${error.message}`,
    //     error.stack,
    //   );
    //   throw error;
    // } finally {
    //   // Release lock
    //   await this.cacheManager.del(lockKey);
    // }
  }

  /**
   * Extract income data from Reclaim callback
   */
  private extractIncomeData(callbackData: any) {
    // Extract the data from the Reclaim callback
    // This would be implemented based on the actual Reclaim callback structure
    return {
      bankName: callbackData.bankName || null,
      monthlyIncome: callbackData.monthlyIncome || null,
      februaryVerified: callbackData.months?.includes('2023-02') || false,
      marchVerified: callbackData.months?.includes('2023-03') || false,
      aprilVerified: callbackData.months?.includes('2023-04') || false,
      februaryBalance: callbackData.balances?.['2023-02'] || false,
      marchBalance: callbackData.balances?.['2023-03'] || false,
      aprilBalance: callbackData.balances?.['2023-04'] || false,
    };
  }

  /**
   * Check if income requirements are met
   */
  private checkIncomeRequirements(
    step: any,
    monthlyIncome: number | null | undefined,
    monthlyVerifications: boolean[],
  ): boolean {
    // If no requirements are set, default to true
    if (!step.minMonthlyIncome && !step.requiredMonths) {
      return true;
    }

    // Check income amount if required
    if (
      step.minMonthlyIncome &&
      (!monthlyIncome || monthlyIncome < Number(step.minMonthlyIncome))
    ) {
      return false;
    }

    // Check number of verified months if required
    if (step.requiredMonths) {
      const verifiedMonths = monthlyVerifications.filter(Boolean).length;
      if (verifiedMonths < step.requiredMonths) {
        return false;
      }
    }

    return true;
  }

  /**
   * Cache management helpers
   */
  private async invalidateSessionCache(sessionId: string) {
    await this.cacheManager.del(`${this.SESSION_CACHE_KEY}${sessionId}`);
  }

  private async clearSessionListCache(userId: string) {
    // Clear all session list cache entries for this user
    const cacheKeys = [
      `${this.SESSION_LIST_CACHE_KEY}requester:${userId}`,
      `${this.SESSION_LIST_CACHE_KEY}requester:${userId}:PENDING`,
      `${this.SESSION_LIST_CACHE_KEY}requester:${userId}:ACCOUNT_VERIFIED`,
      `${this.SESSION_LIST_CACHE_KEY}requester:${userId}:COMPLETED`,
      `${this.SESSION_LIST_CACHE_KEY}requester:${userId}:FAILED`,
      `${this.SESSION_LIST_CACHE_KEY}requester:${userId}:EXPIRED`,
      `${this.SESSION_LIST_CACHE_KEY}verifier:${userId}`,
      `${this.SESSION_LIST_CACHE_KEY}verifier:${userId}:PENDING`,
      `${this.SESSION_LIST_CACHE_KEY}verifier:${userId}:ACCOUNT_VERIFIED`,
      `${this.SESSION_LIST_CACHE_KEY}verifier:${userId}:COMPLETED`,
      `${this.SESSION_LIST_CACHE_KEY}verifier:${userId}:FAILED`,
      `${this.SESSION_LIST_CACHE_KEY}verifier:${userId}:EXPIRED`,
    ];

    for (const key of cacheKeys) {
      await this.cacheManager.del(key);
    }
  }
}
