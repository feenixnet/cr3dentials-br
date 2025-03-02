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
} from '@prisma/client';
import { PrismaService } from 'nestjs-prisma';
import { CacheService } from '../cache/cache.service';
import { PrismaCacheProxy, ProxyMethods } from '../prisma-proxy/prisma.proxy';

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
    proverId: string,
    verifierId?: string,
    minMonthlyIncome?: number,
    requiredMonths?: number,
  ) {
    try {
      // Calculate expiration time (e.g., 24 hours from now)
      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + 24);

      // Create the account verification step first
      const accountStep = await this.verificationStepProxy.create({
        data: {
          stepType: VerificationStepType.ACCOUNT,
          status: VerificationStepStatus.PENDING,
        },
      });

      const incomeStep = await this.verificationStepProxy.create({
        data: {
          stepType: VerificationStepType.INCOME,
          status: VerificationStepStatus.PENDING,
        },
      });

      // Create the verification session with the account step
      const session = await this.verificationSessionProxy.create({
        data: {
          status: SessionStatus.PENDING,
          expiresAt,
          prover: {
            connect: { id: proverId },
          },
          ...(verifierId && {
            verifier: {
              connect: { id: verifierId },
            },
          }),
          accountStep: {
            connect: { id: accountStep.id },
          },
          incomeStep: {
            connect: { id: incomeStep.id },
          },
        },
        include: {
          accountStep: true,
          incomeStep: true,
          prover: true,
          verifier: true,
        },
      });

      // Clear relevant cache entries
      await this.clearSessionListCache(proverId);
      if (verifierId) {
        await this.clearSessionListCache(verifierId);
      }

      this.logger.log(
        `Created new verification session ${session.id} for prover ${proverId}`,
      );
      return session;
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
    const cacheKey = `${this.SESSION_CACHE_KEY}${sessionId}`;
    let session = (await this.cacheManager.get(
      cacheKey,
    )) as VerificationSession;
    if (!session) {
      const foundSession = await this.verificationSessionProxy.findUnique({
        where: { id: sessionId },
        include: {
          accountStep: true,
          incomeStep: true,
          prover: {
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
            },
          },
        },
      });

      if (!foundSession) {
        throw new NotFoundException(
          `Verification session not found: ${sessionId}`,
        );
      }
      session = foundSession;

      // Cache the session
      await this.cacheManager.set(cacheKey, foundSession, this.CACHE_TTL);
    }

    return session;
  }

  /**
   * Get a verification step by ID with caching
   */
  async getVerificationStepById(stepId: string): Promise<VerificationStep> {
    const cacheKey = `${this.STEP_CACHE_KEY}${stepId}`;
    let step = (await this.cacheManager.get(cacheKey)) as VerificationStep;

    if (!step) {
      const foundStep = await this.verificationStepProxy.findUnique({
        where: { id: stepId },
      });

      if (!foundStep) {
        throw new NotFoundException(`Verification step not found: ${stepId}`);
      }

      step = foundStep;

      // Cache the step
      await this.cacheManager.set(cacheKey, foundStep, this.CACHE_TTL);
    }

    return step;
  }

  /**
   * Get all sessions for a prover with caching
   */
  async getSessionsByProverId(
    proverId: string,
    status?: SessionStatus,
  ): Promise<VerificationSession[]> {
    const cacheKey = `${this.SESSION_LIST_CACHE_KEY}prover:${proverId}${status ? `:${status}` : ''}`;
    let sessions = (await this.cacheManager.get(
      cacheKey,
    )) as VerificationSession[];

    if (!sessions) {
      sessions = await this.verificationSessionProxy.findMany({
        where: {
          proverId,
          ...(status && { status }),
        },
        include: {
          accountStep: true,
          incomeStep: true,
          prover: {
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
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      // Cache the sessions list
      await this.cacheManager.set(cacheKey, sessions, this.CACHE_TTL);
    }

    return sessions;
  }

  /**
   * Get all sessions for a verifier with caching
   */
  async getSessionsByVerifierId(
    verifierId: string,
    status?: SessionStatus,
  ): Promise<VerificationSession[]> {
    const cacheKey = `${this.SESSION_LIST_CACHE_KEY}verifier:${verifierId}${status ? `:${status}` : ''}`;
    let sessions = (await this.cacheManager.get(
      cacheKey,
    )) as VerificationSession[];

    if (!sessions) {
      sessions = await this.verificationSessionProxy.findMany({
        where: {
          verifierId,
          ...(status && { status }),
        },
        include: {
          accountStep: true,
          incomeStep: true,
          prover: {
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
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      // Cache the sessions list
      await this.cacheManager.set(cacheKey, sessions, this.CACHE_TTL);
    }

    return sessions;
  }

  /**
   * Initiate the account verification step
   */
  async initiateAccountVerification(sessionId: string) {
    try {
      const session = await this.getSessionById(sessionId);

      if (session.status !== SessionStatus.PENDING) {
        throw new BadRequestException(
          `Session is not in pending status: ${sessionId}`,
        );
      }

      // Generate Reclaim URL for account verification
      const callbackUrl = `${process.env.APP_URL}/api/verification/callback/${session.accountStepId}`;

      // Use reclaim service to generate request config
      const reclaimConfig = await this.reclaimService.generateConfig({
        providerId: 'bank-statement',
        contextMessage: 'Please verify your bank account ownership',
        additionalParams: {
          callbackUrl,
          stepId: session.accountStepId,
        },
        verificationStepId: session.accountStepId,
      });

      // Update the verification step
      await this.verificationStepProxy.update({
        where: { id: session.accountStepId },
        data: {
          status: VerificationStepStatus.INITIATED,
          reclaimUrl: reclaimConfig.reclaimProofRequestConfig,
          reclaimCallback: callbackUrl,
        },
      });

      // Invalidate cache
      await this.invalidateSessionCache(sessionId);
      await this.cacheManager.del(
        `${this.STEP_CACHE_KEY}${session.accountStepId}`,
      );

      return {
        sessionId: session.id,
        stepId: session.accountStepId,
        stepType: VerificationStepType.ACCOUNT,
        reclaimConfig: reclaimConfig.reclaimProofRequestConfig,
      };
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
        where: { accountStepId: stepId },
        include: { prover: true },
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

        // Update session status
        await this.verificationSessionProxy.update({
          where: { id: session.id },
          data: { status: SessionStatus.ACCOUNT_VERIFIED },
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
      await this.clearSessionListCache(session.proverId);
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
  async initiateIncomeVerification(
    sessionId: string,
    minMonthlyIncome?: number,
    requiredMonths?: number,
  ) {
    try {
      const session = await this.getSessionById(sessionId);

      if (session.status !== SessionStatus.ACCOUNT_VERIFIED) {
        throw new BadRequestException(
          `Account verification must be completed first: ${sessionId}`,
        );
      }

      if (session.incomeStepId) {
        throw new BadRequestException(
          `Income verification step already exists: ${sessionId}`,
        );
      }

      // Create income verification step
      const incomeStep = await this.verificationStepProxy.create({
        data: {
          stepType: VerificationStepType.INCOME,
          status: VerificationStepStatus.PENDING,
          minMonthlyIncome: minMonthlyIncome
            ? minMonthlyIncome.toString()
            : null,
          requiredMonths: requiredMonths || null,
        },
      });

      // Connect the income step to the session
      await this.verificationSessionProxy.update({
        where: { id: sessionId },
        data: {
          incomeStep: {
            connect: { id: incomeStep.id },
          },
        },
      });

      // Generate Reclaim URL for income verification
      const callbackUrl = `${process.env.APP_URL}/api/verification/callback/${incomeStep.id}`;

      // Use reclaim service to generate request config
      const reclaimConfig = await this.reclaimService.generateConfig({
        providerId: 'income-verification', // This should match your Reclaim provider ID
        contextMessage: 'Please verify your monthly income',
        additionalParams: {
          callbackUrl,
          stepId: incomeStep.id,
          minMonthlyIncome,
          requiredMonths,
        },
        verificationStepId: incomeStep.id,
      });

      // Update the verification step with the URL
      await this.verificationStepProxy.update({
        where: { id: incomeStep.id },
        data: {
          status: VerificationStepStatus.INITIATED,
          reclaimUrl: reclaimConfig.reclaimProofRequestConfig,
          reclaimCallback: callbackUrl,
        },
      });

      // Invalidate cache
      await this.invalidateSessionCache(sessionId);

      return {
        sessionId,
        stepId: incomeStep.id,
        stepType: VerificationStepType.INCOME,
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
    const lockKey = `${this.CALLBACK_PROCESS_LOCK}${stepId}`;

    // Try to acquire a lock to prevent duplicate processing
    const existingLock = await this.cacheManager.get(lockKey);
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
        where: { incomeStepId: stepId },
        include: { prover: true, accountStep: true },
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

      // Extract income verification data
      const {
        bankName,
        monthlyIncome,
        februaryVerified,
        marchVerified,
        aprilVerified,
        februaryBalance,
        marchBalance,
        aprilBalance,
      } = this.extractIncomeData(callbackData);

      // Check if income requirements are met
      const meetsRequirements =
        isVerified &&
        this.checkIncomeRequirements(step, monthlyIncome, [
          februaryVerified,
          marchVerified,
          aprilVerified,
        ]);

      if (meetsRequirements) {
        // Update step status and data
        await this.verificationStepProxy.update({
          where: { id: stepId },
          data: {
            status: VerificationStepStatus.VERIFIED,
            callbackData,
            bankName,
            monthlyIncome,
            februaryVerified,
            marchVerified,
            aprilVerified,
            februaryBalance,
            marchBalance,
            aprilBalance,
            proofData: callbackData.proofData || null,
          },
        });

        // Update session status
        await this.verificationSessionProxy.update({
          where: { id: session.id },
          data: { status: SessionStatus.COMPLETED },
        });
      } else {
        // Update step status with failure
        await this.verificationStepProxy.update({
          where: { id: stepId },
          data: {
            status: VerificationStepStatus.FAILED,
            callbackData,
            bankName,
            monthlyIncome,
            februaryVerified,
            marchVerified,
            aprilVerified,
            februaryBalance,
            marchBalance,
            aprilBalance,
            proofData: callbackData.proofData || null,
          },
        });
      }

      // Invalidate caches
      await this.invalidateSessionCache(session.id);
      await this.clearSessionListCache(session.proverId);
      if (session.verifierId) {
        await this.clearSessionListCache(session.verifierId);
      }
      await this.cacheManager.del(`${this.STEP_CACHE_KEY}${stepId}`);

      return {
        success: meetsRequirements,
        sessionId: session.id,
        stepId,
        meetsRequirements,
        status: meetsRequirements
          ? VerificationStepStatus.VERIFIED
          : VerificationStepStatus.FAILED,
      };
    } catch (error) {
      this.logger.error(
        `Failed to process income verification callback: ${error.message}`,
        error.stack,
      );
      throw error;
    } finally {
      // Release lock
      await this.cacheManager.del(lockKey);
    }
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
      `${this.SESSION_LIST_CACHE_KEY}prover:${userId}`,
      `${this.SESSION_LIST_CACHE_KEY}prover:${userId}:PENDING`,
      `${this.SESSION_LIST_CACHE_KEY}prover:${userId}:ACCOUNT_VERIFIED`,
      `${this.SESSION_LIST_CACHE_KEY}prover:${userId}:COMPLETED`,
      `${this.SESSION_LIST_CACHE_KEY}prover:${userId}:FAILED`,
      `${this.SESSION_LIST_CACHE_KEY}prover:${userId}:EXPIRED`,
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
