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
  Inject,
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
import { PrismaCacheProxy, ProxyMethods } from '../prisma-proxy/prisma.proxy';
import { CreateIncomeVerificationSessionDto } from './dto/create-income-verification-session.dto';
import { Proof, ReclaimProofRequest } from '@reclaimprotocol/js-sdk';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { VerificationLinkService } from './verification-link.service';

@Injectable()
export class VerificationService {
  private readonly logger = new Logger(VerificationService.name);

  // Cache keys and TTLs
  private readonly SESSION_CACHE_KEY = 'verification_session:';
  private readonly SESSION_LIST_CACHE_KEY = 'verification_sessions:';
  private readonly STEP_CACHE_KEY = 'verification_step:';
  private readonly CALLBACK_PROCESS_LOCK = 'verification_callback_lock:';
  private readonly LOCK_TTL = 60 * 1000; // 1 minute

  private verificationStepProxy: ProxyMethods<'verificationStep'>;
  private verificationSessionProxy: ProxyMethods<'verificationSession'>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly reclaimService: ReclaimService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    private cacheProxy: PrismaCacheProxy,
    private verificationLinkService: VerificationLinkService,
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
    verifierData: string,
    params: CreateIncomeVerificationSessionDto,
  ) {
    try {
      const expiryDateTime = new Date(`${params.expiryDate}T23:59:59.999Z`);
      const data = {
        status: SessionStatus.PENDING,
        expiresAt: expiryDateTime,
        title: params.title,
        description: params.description,
        requester: { connect: { id: requesterId } },
        requirements: JSON.stringify(params),
      };
      if (verifierId) {
        (data as any).verifier = { connect: { id: verifierId } };
      }
      if (verifierData) {
        (data as any).verifierData = verifierData;
      }

      const session = await this.verificationSessionProxy.create({
        data,
      });
      const verificationLink =
        await this.verificationLinkService.generateVerificationLink(session.id);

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
        verificationLink,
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
        verificationLink: true,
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
        verificationLink: true,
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
      const callbackUrl = `${process.env.APP_URL}/verification/callback/${step.id}`;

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
      const reclaimProofRequest =
        await ReclaimProofRequest.fromJsonString(reclaimConfig);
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
      await this.verificationSessionProxy.update({
        where: { id: step.verificationSessionId },
        data: {
          status: SessionStatus.PROCESSING,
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
  async processAccountVerificationCallback(
    stepId: string,
    proofCallbackData: Object,
  ) {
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

      let proof: Proof;
      try {
        proof = await this.reclaimService.receiveProofs(proofCallbackData);
      } catch (error) {
        await this.verificationStepProxy.update({
          where: { id: stepId },
          data: {
            status: VerificationStepStatus.FAILED,
            callbackData: JSON.stringify(proofCallbackData),
            proofData: undefined,
          },
        });
        this.logger.error(`Failed to verify reclaim proof: ${error.message}`);
        throw error;
      }

      if (proof) {
        // Update step status
        await this.verificationStepProxy.update({
          where: { id: stepId },
          data: {
            status: VerificationStepStatus.VERIFIED,
            callbackData: JSON.stringify(proofCallbackData),
            proofData: JSON.stringify(proof),
          },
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
        success: true,
        sessionId: session.id,
        stepId,
        status: VerificationStepStatus.VERIFIED,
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
      if (step.status !== VerificationStepStatus.PENDING) {
        return step;
      }
      const accountStep = await this.prisma.verificationStep.findFirst({
        where: {
          verificationSessionId: step.verificationSessionId,
          stepType: VerificationStepType.BANK_ACCOUNT_OWNERSHIP,
          order: step.order - 1,
        },
      });
      if (
        !accountStep ||
        accountStep.status !== VerificationStepStatus.VERIFIED
      ) {
        throw new BadRequestException(
          `Account verification step not found or not verified for income verification`,
        );
      }

      const proofData = JSON.parse(accountStep?.proofData as string);
      let proofDetails = {};
      proofData.forEach((item: Proof) => {
        const context = item.claimData.context;
        try {
          const extractedData = JSON.parse(context);
          proofDetails = {
            ...proofDetails,
            ...extractedData.extractedParameters,
          };
        } catch (error) {
          console.error(error);
        }
      });
      const accountId = (proofDetails as any).id;
      const requiredMonths = JSON.parse(
        accountStep?.parameters as string,
      )?.requiredMonths;

      // Calculate fromDate and toDate based on requiredMonths
      const today = new Date();

      // Calculate the date that is 'requiredMonths' months ago
      const fromDate = new Date(today);
      fromDate.setMonth(today.getMonth() - requiredMonths);

      // Format dates as YYYYMMDD
      const formatDate = (date: Date): string => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}${month}${day}`;
      };

      const formattedFromDate = formatDate(fromDate);
      const formattedToDate = formatDate(today);

      this.logger.log(
        `Income verification period: ${formattedFromDate} to ${formattedToDate}`,
      );
      // Generate Reclaim URL for account verification
      const callbackUrl = `${process.env.APP_URL}/verification/callback/${step.id}`;

      // Use reclaim service to generate request config
      const reclaimConfig = await this.reclaimService.generateConfig({
        providerId: 'chase-income',
        contextMessage: 'Please verify your bank account ownership',
        additionalParams: {
          callbackUrl,
          stepId,
          accountId,
          fromDate: formattedFromDate,
          toDate: formattedToDate,
        },
        verificationStepId: stepId,
      });
      const reclaimProofRequest =
        await ReclaimProofRequest.fromJsonString(reclaimConfig);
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

  async processIncomeVerificationCallback(
    stepId: string,
    proofCallbackData: Object,
  ) {
    const lockKey = `${this.CALLBACK_PROCESS_LOCK}${stepId}`;
    // // Try to acquire a lock to prevent duplicate processing
    const existingLock = await this.cacheManager.get(lockKey);
    if (existingLock) {
      this.logger.warn(
        `Callback for step ${stepId} is already being processed`,
      );
      return { status: 'processing' };
    }
    try {
      //   // Set lock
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

      let proof: Proof;
      try {
        proof = await this.reclaimService.receiveProofs(proofCallbackData);
      } catch (error) {
        await this.verificationStepProxy.update({
          where: { id: stepId },
          data: {
            status: VerificationStepStatus.FAILED,
            callbackData: JSON.stringify(proofCallbackData),
            proofData: undefined,
          },
        });
        this.logger.error(`Failed to verify reclaim proof: ${error.message}`);
        throw error;
      }

      if (proof) {
        // Update step status
        await this.verificationStepProxy.update({
          where: { id: stepId },
          data: {
            status: VerificationStepStatus.VERIFIED,
            callbackData: JSON.stringify(proofCallbackData),
            proofData: JSON.stringify(proof),
          },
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
        success: true,
        sessionId: session.id,
        stepId,
        status: VerificationStepStatus.VERIFIED,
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

  async onSubmitChaseVerification(sessionId: string) {
    const session = await this.verificationSessionProxy.findUnique({
      where: { id: sessionId },
    });

    if (!session) {
      throw new NotFoundException(`Session not found: ${sessionId}`);
    }

    const steps = await this.verificationStepProxy.findMany({
      where: { verificationSessionId: sessionId },
    });

    for (const step of steps) {
      if (step.status !== VerificationStepStatus.VERIFIED) {
        throw new BadRequestException(
          `Step ${step.id} is not verified for session ${sessionId}`,
        );
      }
    }

    const updatedSession = await this.verificationSessionProxy.update({
      where: { id: sessionId },
      data: { status: SessionStatus.REVIEWING },
    });

    return updatedSession;
  }

  async updateSessionMetadata(
    sessionId: string,
    metadata: Record<string, any>,
  ) {
    const updatedSession = await this.verificationSessionProxy.update({
      where: { id: sessionId },
      data: { metadata },
    });
    return updatedSession;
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
