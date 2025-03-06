/* eslint-disable @typescript-eslint/restrict-template-expressions */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
// src/verification/verification.controller.ts
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Logger,
  BadRequestException,
  NotFoundException,
  Request,
  HttpStatus,
  HttpCode,
  Header,
} from '@nestjs/common';
import { VerificationService } from './verification-session.service';
import { PrivyAuthGuard } from '../privy/privy-auth.guard';
import { Public } from '../privy/privy.decorators';
import { SessionStatus, VerificationStepType } from '@prisma/client';
import { CreateIncomeVerificationSessionDto } from './dto/create-income-verification-session.dto';
import { Proof, verifyProof } from '@reclaimprotocol/js-sdk';
@Controller('verification')
@UseGuards(PrivyAuthGuard)
export class VerificationController {
  private readonly logger = new Logger(VerificationController.name);

  constructor(private readonly verificationService: VerificationService) {}

  @Post('sessions/income')
  async createSession(
    @Request() req,
    @Body()
    body: {
      verifierId: string;
      params: CreateIncomeVerificationSessionDto;
    },
  ) {
    try {
      // Get current user ID from Privy auth context
      const requesterId = req.user.id;

      // Create verification session
      const session = await this.verificationService.createVerificationSession(
        requesterId,
        body.verifierId,
        body.params,
      );

      return {
        success: true,
        message: 'Verification session created successfully',
        data: session,
      };
    } catch (error) {
      this.logger.error(
        `Failed to create verification session: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  @Get('sessions/:sessionId')
  async getSession(@Request() req, @Param('sessionId') sessionId: string) {
    try {
      const session = await this.verificationService.getSessionById(sessionId);

      const userId = req.user.id;
      if (session.requesterId !== userId && session.verifierId !== userId) {
        throw new NotFoundException('Session not found');
      }

      return session;
    } catch (error) {
      this.logger.error(`Failed to get session: ${error.message}`, error.stack);
      throw error;
    }
  }

  @Get('requester/sessions')
  async getSessionsRequester(
    @Request() req,
    @Query('status') status?: SessionStatus,
  ) {
    try {
      const userId = req.user.id;

      // Check both prover and verifier sessions
      const proverSessions =
        await this.verificationService.getSessionsByRequesterId(userId, status);

      return {
        success: true,
        proverSessions,
      };
    } catch (error) {
      this.logger.error(
        `Failed to get sessions: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  @Get('verifier/sessions')
  async getSessionsVerifier(
    @Request() req,
    @Query('status') status?: SessionStatus,
  ) {
    try {
      const userId = req.user.id;

      const verifierSessions =
        await this.verificationService.getSessionsByVerifierId(userId, status);

      return {
        success: true,
        verifierSessions,
      };
    } catch (error) {
      this.logger.error(
        `Failed to get sessions: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  @Get('steps/:stepId')
  async getStep(@Param('stepId') stepId: string) {
    const step = await this.verificationService.getVerificationStepById(stepId);
    return step;
  }

  @Post('initiate-chase-verification')
  async initiateChaseVerification(
    @Request() req,
    @Body()
    body: {
      stepId: string;
    },
  ) {
    try {
      // Security check - ensure user owns the session
      const step = await this.verificationService.getVerificationStepById(
        body.stepId,
      );
      const session = await this.verificationService.getSessionById(
        step.verificationSessionId,
      );
      if (session.verifierId !== req.user.id) {
        throw new NotFoundException('Session not found');
      }
      let result;
      if (step.stepType === VerificationStepType.BANK_ACCOUNT_OWNERSHIP) {
        result = await this.verificationService.initiateAccountVerification(
          body.stepId,
        );
      } else if (step.stepType === VerificationStepType.BANK_INCOME) {
        result = await this.verificationService.initiateIncomeVerification(
          body.stepId,
        );
      }

      return {
        success: true,
        message: 'Bank account verification initiated successfully',
        data: result,
      };
    } catch (error) {
      this.logger.error(
        `Failed to initiate account verification: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  @Post('submit-chase-verification')
  async submitChaseVerification(
    @Request() req,
    @Body()
    body: {
      sessionId: string;
    },
  ) {
    try {
      const session = await this.verificationService.getSessionById(
        body.sessionId,
      );
      if (session.verifierId !== req.user.id) {
        throw new NotFoundException('Session not found');
      }

      if (session.status === SessionStatus.REVIEWING) {
        throw new BadRequestException('Session is already in reviewing status');
      }

      const result = await this.verificationService.onSubmitChaseVerification(
        body.sessionId,
      );

      return {
        success: true,
        message: 'Chase verification submitted successfully',
        data: result,
      };
    } catch (error) {
      this.logger.error(
        `Failed to initiate income verification: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('callback/:stepId')
  async handleCallback(@Param('stepId') stepId: string, @Body() proof: Object) {
    try {
      const result =
        await this.verificationService.processIncomeVerificationCallback(
          stepId,
          proof,
        );
      return { success: true, data: result };
    } catch (error) {
      this.logger.error(
        `Failed to process callback: ${error.message}`,
        error.stack,
      );

      // Return 200 even on error to prevent Reclaim from retrying unnecessarily
      return {
        success: false,
        error: error.message,
      };
    }
  }
}
