import { Module } from '@nestjs/common';
import { VerificationService } from './verification-session.service';
import { VerificationController } from './verification-session.controller';
import { PrismaProxyModule } from 'src/prisma-proxy/prisma.module';
import { ReclaimModule } from 'src/reclaim/reclaim.module';
import { reclaimConfig } from 'src/config/reclaim.config';
import { VerificationLinkService } from './verification-link.service';
import { ScheduleModule } from '@nestjs/schedule';
import { JobService } from './job.service';
import { QueueModule } from 'src/queue/queue.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaProxyModule,
    ReclaimModule.register({
      appId: process.env.RECLAIM_APP_ID!,
      appSecret: process.env.RECLAIM_APP_SECRET!,
      providers: reclaimConfig().providers,
    }),
    QueueModule,
  ],
  controllers: [VerificationController],
  providers: [VerificationService, VerificationLinkService, JobService],
})
export class VerificationSessionModule {}
