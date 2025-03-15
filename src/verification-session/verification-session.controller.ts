/* eslint-disable @typescript-eslint/restrict-template-expressions */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
// src/verification/verification.controller.ts
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  NotFoundException,
  Param,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { SessionStatus, VerificationStepType } from '@prisma/client';
import { PrivyAuthGuard } from '../privy/privy-auth.guard';
import { Public } from '../privy/privy.decorators';
import { CreateIncomeVerificationSessionDto } from './dto/create-income-verification-session.dto';
import { VerificationService } from './verification-session.service';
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
      verifierData: string;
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
        body.verifierData,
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

  @Post('sessions/:sessionId/approve')
  async approveSession(@Request() req, @Param('sessionId') sessionId: string) {
    try {
      const userId = req.user.id;

      // Get the session to verify the user is the verifier
      const session = await this.verificationService.getSessionById(sessionId);

      if (session.requesterId !== userId) {
        throw new ForbiddenException(
          'Only the requester can approve this session',
        );
      }

      const updatedSession = await this.verificationService.updateSession(
        sessionId,
        {
          status: SessionStatus.COMPLETED,
        },
      );
      return {
        success: true,
        message: 'Verification session approved successfully',
        data: updatedSession,
      };
    } catch (error) {
      this.logger.error(
        `Failed to approve verification session: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  @Post('sessions/:sessionId/reject')
  async rejectSession(
    @Request() req,
    @Param('sessionId') sessionId: string,
    @Body() body: { reason: string },
  ) {
    try {
      const userId = req.user.id;

      // Get the session to verify the user is the verifier
      const session = await this.verificationService.getSessionById(sessionId);

      if (session.requesterId !== userId) {
        throw new ForbiddenException(
          'Only the requester can reject this session',
        );
      }

      const updatedSession = await this.verificationService.updateSession(
        sessionId,
        {
          status: SessionStatus.FAILED,
          rejectionReason: body.reason,
        },
      );

      return {
        success: true,
        message: 'Verification session rejected successfully',
        data: updatedSession,
      };
    } catch (error) {
      this.logger.error(
        `Failed to reject verification session: ${error.message}`,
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
  async getStep(@Request() req, @Param('stepId') stepId: string) {
    try {
      const userId = req.user.id;
      const step = await this.verificationService.getVerificationStepById(
        userId,
        stepId,
      );
      return step;
    } catch (error) {
      this.logger.error(`Failed to get step: ${error.message}`, error.stack);
      throw error;
    }
  }

  @Post('session/:sessionId/metadata')
  async updateSessionMetadata(
    @Request() req,
    @Param('sessionId') sessionId: string,
    @Body() body: { metadata: Record<string, any> },
  ) {
    try {
      const userId = req.user.id;

      // Get the session to verify ownership
      const session = await this.verificationService.getSessionById(sessionId);

      // Check if the user is either the requester or verifier of the session
      if (session.requesterId !== userId && session.verifierId !== userId) {
        throw new NotFoundException('Session not found');
      }

      // Update the session metadata
      const updatedSession =
        await this.verificationService.updateSessionMetadata(
          sessionId,
          body.metadata,
        );

      return {
        success: true,
        message: 'Session metadata updated successfully',
        data: updatedSession,
      };
    } catch (error) {
      this.logger.error(
        `Failed to update session metadata: ${error.message}`,
        error.stack,
      );
      throw error;
    }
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
      const userId = req.user.id;
      // Security check - ensure user owns the session
      const step = await this.verificationService.getVerificationStepById(
        userId,
        body.stepId,
      );
      const session = await this.verificationService.getSessionById(
        step.verificationSessionId,
      );
      if (session.verifierId !== userId) {
        throw new NotFoundException('Session not found');
      }
      let result;
      if (step.stepType === VerificationStepType.BANK_ACCOUNT_OWNERSHIP) {
        result = await this.verificationService.initiateAccountVerification(
          userId,
          body.stepId,
        );
      } else if (step.stepType === VerificationStepType.BANK_INCOME) {
        result = await this.verificationService.initiateIncomeVerification(
          userId,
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
      const result = await this.verificationService.processVerificationCallback(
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

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('test-query/:sessionId')
  async testQuery(@Param('sessionId') sessionId: string) {
    const result = await this.verificationService.getSessionById(sessionId);
    return { success: true, data: result };
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('test-update-session')
  async updateSession(@Body() body: { sessionId: string }) {
    const result = await this.verificationService.updateSession(
      body.sessionId,
      {
        status: SessionStatus.COMPLETED,
      },
    );
    return { success: true, data: result };
  }
}
