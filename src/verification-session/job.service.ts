import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SessionStatus } from '@prisma/client';
import { PrismaCacheProxy, ProxyMethods } from 'src/prisma-proxy/prisma.proxy';
@Injectable()
export class JobService {
  private readonly logger = new Logger(JobService.name);
  private verificationSessionProxy: ProxyMethods<'verificationSession'>;
  private userProxy: ProxyMethods<'user'>;
  constructor(private cacheProxy: PrismaCacheProxy) {
    this.verificationSessionProxy = this.cacheProxy.createProxy(
      'verificationSession',
    );
    this.userProxy = this.cacheProxy.createProxy('user');
  }
  @Cron(CronExpression.EVERY_10_SECONDS)
  async handleCron() {
    const waitingRequests = await this.verificationSessionProxy.findMany(
      {
        where: {
          status: SessionStatus.PENDING,
          verifierId: null,
          verifierData: {
            not: undefined,
          },
        },
      },
      0,
    );
    console.log(waitingRequests);
    for (const request of waitingRequests) {
      const verifierData = request.verifierData;
      if (typeof verifierData === 'string') {
        const jsonVerifierData = JSON.parse(verifierData);
        console.log(jsonVerifierData);
        const user = await this.userProxy.findFirst({
          where: {
            OR: [
              {
                walletAddress: {
                  equals: jsonVerifierData?.data?.trim(),
                  mode: 'insensitive',
                },
              },
              {
                email: {
                  equals: jsonVerifierData?.data?.trim(),
                  mode: 'insensitive',
                },
              },
              {
                phoneNumber: {
                  equals: jsonVerifierData?.data?.trim(),
                  mode: 'insensitive',
                },
              },
            ],
          },
        });
        if (user) {
          await this.verificationSessionProxy.update({
            where: {
              id: request.id,
            },
            data: { verifierId: user.id },
          });
        }
      }
    }
  }
}
