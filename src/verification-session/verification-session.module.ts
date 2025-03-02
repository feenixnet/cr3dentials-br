import { Module } from '@nestjs/common';
import { VerificationService } from './verification-session.service';
import { VerificationController } from './verification-session.controller';
import { PrismaProxyModule } from 'src/prisma-proxy/prisma.module';
import { ReclaimModule } from 'src/reclaim/reclaim.module';
import { reclaimConfig } from 'src/config/reclaim.config';
import { CacheModule } from 'src/cache/cache.module';
@Module({
  imports: [
    PrismaProxyModule,
    ReclaimModule.register({
      appId: process.env.RECLAIM_APP_ID!,
      appSecret: process.env.RECLAIM_APP_SECRET!,
      providers: reclaimConfig().providers,
    }),
    CacheModule,
  ],
  controllers: [VerificationController],
  providers: [VerificationService],
})
export class VerificationSessionModule {}
