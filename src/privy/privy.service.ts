// src/privy/privy.service.ts
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthTokenClaims, PrivyClient, User } from '@privy-io/server-auth';
import { PrismaService } from 'nestjs-prisma';

@Injectable()
export class PrivyService {
  private readonly logger = new Logger(PrivyService.name);
  private readonly privyClient: PrivyClient;
  private readonly privyApiUrl: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const privyAppId = this.configService.get<string>('PRIVY_APP_ID');
    const privyAppSecret = this.configService.get<string>('PRIVY_APP_SECRET');
    this.privyClient = new PrivyClient(privyAppId!, privyAppSecret!);
  }

  /**
   * Verify a Privy token and return the associated user
   */
  async verifyToken(token: string) {
    try {
      const verificationKey = `-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE+yw2PCwoYZqVawiy13BC1XpEwQ55T3tF0Jnr19YUKJW1yiF4LoVlEPTbzRIK6AtrArZFlxHOeG8//XetP0BzBw==
-----END PUBLIC KEY-----`;
      const verifiedClaims: AuthTokenClaims =
        await this.privyClient.verifyAuthToken(token, verificationKey);

      if (!verifiedClaims) {
        throw new UnauthorizedException('Invalid token');
      }

      // Get user details from Privy with the verified userId
      const privyUser: User = await this.privyClient.getUserById(
        verifiedClaims.userId,
      );

      if (!privyUser) {
        throw new UnauthorizedException('User not found in Privy');
      }

      const user = await this.prisma.user.upsert({
        where: {
          id: privyUser.id,
        },
        update: {
          email: privyUser.email?.address,
          walletAddress: privyUser.wallet?.address,
          phoneNumber: privyUser.phone?.number,
        },
        create: {
          id: privyUser.id,
          email: privyUser.email?.address,
          walletAddress: privyUser.wallet?.address,
          phoneNumber: privyUser.phone?.number,
        },
      });

      return user;
    } catch (error) {
      this.logger.error(
        `Failed to verify Privy token: ${error.message}`,
        error.stack,
      );
      throw new UnauthorizedException('Failed to authenticate');
    }
  }
}
