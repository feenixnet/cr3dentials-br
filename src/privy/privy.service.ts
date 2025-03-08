// src/privy/privy.service.ts
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SessionStatus } from '@prisma/client';
import { AuthTokenClaims, PrivyClient, User } from '@privy-io/server-auth';
import { PrismaCacheProxy, ProxyMethods } from 'src/prisma-proxy/prisma.proxy';

@Injectable()
export class PrivyService {
  private readonly logger = new Logger(PrivyService.name);
  private readonly privyClient: PrivyClient;
  private verificationSessionProxy: ProxyMethods<'verificationSession'>;
  private userProxy: ProxyMethods<'user'>;

  constructor(
    private readonly configService: ConfigService,
    private cacheProxy: PrismaCacheProxy,
  ) {
    this.verificationSessionProxy = this.cacheProxy.createProxy(
      'verificationSession',
    );
    this.userProxy = this.cacheProxy.createProxy('user');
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

      let user = await this.userProxy.findUnique(
        {
          where: {
            id: privyUser.id,
          },
        },
        24 * 60 * 60 * 1000,
      );

      if (!user) {
        user = await this.userProxy.upsert({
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
      }

      const waitingRequests = await this.verificationSessionProxy.findMany({
        where: {
          OR: [
            {
              verifierData: {
                equals: user.walletAddress,
                mode: 'insensitive',
              },
            },
            {
              verifierData: {
                equals: user.email,
                mode: 'insensitive',
              },
            },
            {
              verifierData: {
                equals: user.phoneNumber,
                mode: 'insensitive',
              },
            },
          ],
          status: SessionStatus.PENDING,
          verifierId: null,
        },
      });

      await this.verificationSessionProxy.updateMany({
        where: {
          id: {
            in: waitingRequests.map((request) => request.id),
          },
        },
        data: { verifierId: user.id },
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
