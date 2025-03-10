// src/verification/verification-link.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from 'nestjs-prisma';
import { randomBytes } from 'crypto';
import {
  SessionStatus,
  VerificationSession,
  VerificationStep,
} from '@prisma/client';
import { PrismaCacheProxy, ProxyMethods } from 'src/prisma-proxy/prisma.proxy';

@Injectable()
export class VerificationLinkService {
  private readonly logger = new Logger(VerificationLinkService.name);
  private verificationLinkProxy: ProxyMethods<'verificationLink'>;
  private verificationSessionProxy: ProxyMethods<'verificationSession'>;

  constructor(
    private cacheProxy: PrismaCacheProxy,
    private readonly configService: ConfigService,
  ) {
    this.verificationLinkProxy =
      this.cacheProxy.createProxy('verificationLink');
    this.verificationSessionProxy = this.cacheProxy.createProxy(
      'verificationSession',
    );
  }

  /**
   * Generate a unique verification link for a session
   * @param sessionId - The ID of the verification session
   * @returns An object containing the verification link and token
   */
  async generateVerificationLink(
    sessionId: string,
  ): Promise<{ link: string; token: string }> {
    try {
      const session = await this.verificationSessionProxy.findUnique({
        where: { id: sessionId },
      });

      if (!session) {
        throw new Error(`Verification session not found: ${sessionId}`);
      }

      // Generate a secure random token
      const token = this.generateSecureToken();
      const expirationTime = this.configService.get<string>(
        'TOKEN_EXPIRATION_TIME',
      );
      // Store the token in the database linked to this session
      await this.verificationLinkProxy.create({
        data: {
          token,
          expiresAt: new Date(Date.now() + Number(expirationTime)),
          verificationSessionId: sessionId,
        },
      });

      // Get the frontend URL from environment
      const frontendUrl = this.configService.get<string>('FRONTEND_URL');

      // Create the verification link
      const verificationLink = `${frontendUrl}/prover/verification/verify?token=${token}&sessionId=${sessionId}`;

      this.logger.log(`Generated verification link for session ${sessionId}`);

      return {
        link: verificationLink,
        token,
      };
    } catch (error) {
      this.logger.error(
        `Failed to generate verification link: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Validate a verification token and return the associated session
   * @param token - The verification token to validate
   * @returns The verification session associated with the token
   */
  async validateVerificationToken(token: string): Promise<VerificationStep> {
    try {
      const verificationLink = await this.verificationLinkProxy.findUnique({
        where: { token },
        include: {
          verificationSession: true,
        },
      });

      if (!verificationLink) {
        throw new Error('Invalid verification token');
      }

      if (verificationLink.expiresAt < new Date()) {
        throw new Error('Verification token has expired');
      }

      if (verificationLink.usedAt) {
        throw new Error('Verification token has already been used');
      }

      return (verificationLink as any).verificationStep as VerificationStep;
    } catch (error) {
      this.logger.error(
        `Failed to validate verification token: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Mark a verification token as used
   * @param token - The verification token to mark as used
   */
  async markTokenAsUsed(token: string): Promise<void> {
    try {
      await this.verificationLinkProxy.update({
        where: { token },
        data: { usedAt: new Date() },
      });
    } catch (error) {
      this.logger.error(
        `Failed to mark token as used: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Generate a secure random token
   * @returns A secure random token string
   */
  private generateSecureToken(): string {
    return randomBytes(32).toString('hex');
  }
}
