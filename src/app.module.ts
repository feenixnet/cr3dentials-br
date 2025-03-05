import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validate } from 'class-validator';
import { reclaimConfig } from './config/reclaim.config';
import { PrivyModule } from './privy/privy.module';
import { PrismaModule } from 'nestjs-prisma';
import { UserModule } from './user/user.module';
import { CacheModule } from './cache/cache.module';
import { VerificationSessionModule } from './verification-session/verification-session.module';
import { APP_GUARD } from '@nestjs/core';
import { PrivyAuthGuard } from './privy/privy-auth.guard';
import { PrismaProxyModule } from './prisma-proxy/prisma.module';
import { HealthModule } from './health/health.module';
@Module({
  imports: [
    ConfigModule.forRoot({
      validate,
      load: [reclaimConfig],
      isGlobal: true,
    }),
    PrivyModule,
    PrismaModule.forRoot({
      isGlobal: true,
    }),
    UserModule,
    CacheModule,
    PrismaModule,
    PrismaProxyModule,
    VerificationSessionModule,
    HealthModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: PrivyAuthGuard,
    },
  ],
})
export class AppModule {}
