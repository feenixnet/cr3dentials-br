import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma, SessionStatus } from '@prisma/client';
import { PrismaCacheProxy, ProxyMethods } from 'src/prisma-proxy/prisma.proxy';
import { PrismaService } from 'nestjs-prisma';
@Injectable()
export class JobService {
  constructor(private prisma: PrismaService) {}
  @Cron(CronExpression.EVERY_10_SECONDS)
  async handleCron() {
    const waitingRequests = await this.prisma.verificationSession.findMany({
      where: {
        status: SessionStatus.PENDING,
        verifierId: null,
        verifierData: {
          not: undefined,
        },
      },
    });
    for (const request of waitingRequests) {
      const verifierData = request.verifierData as Prisma.JsonObject;
      const jsonVerifierData = verifierData;
      const user = await this.prisma.user.findFirst({
        where: {
          OR: [
            {
              walletAddress: {
                equals: jsonVerifierData?.data?.toString().trim(),
                mode: 'insensitive',
              },
            },
            {
              email: {
                equals: jsonVerifierData?.data?.toString().trim(),
                mode: 'insensitive',
              },
            },
            {
              phoneNumber: {
                equals: jsonVerifierData?.data?.toString().trim(),
                mode: 'insensitive',
              },
            },
          ],
        },
      });
      if (user) {
        await this.prisma.verificationSession.update({
          where: {
            id: request.id,
          },
          data: { verifierId: user.id },
        });
      }
    }
  }
}
