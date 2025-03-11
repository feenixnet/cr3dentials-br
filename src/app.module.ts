import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validate } from 'class-validator';
import { reclaimConfig } from './config/reclaim.config';
import { PrivyModule } from './privy/privy.module';
import { PrismaModule } from 'nestjs-prisma';
import { UserModule } from './user/user.module';
import { VerificationSessionModule } from './verification-session/verification-session.module';
import { PrismaProxyModule } from './prisma-proxy/prisma.module';
import { HealthModule } from './health/health.module';
import { createKeyv } from '@keyv/redis';
import { CacheModule } from '@nestjs/cache-manager';
import { EmailModule } from './email/email.module';
import { QueueModule } from './queue/queue.module';
import { ThrottlerModule } from '@nestjs/throttler';
@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [
        {
          ttl: 60000,
          limit: 100,
        },
      ],
    }),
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
    CacheModule.registerAsync({
      isGlobal: true,
      useFactory: async () => {
        return {
          stores: [createKeyv(process.env.REDIS_URL)],
        };
      },
    }),
    EmailModule.forRoot({
      apiKey: process.env.RESEND_API_KEY!,
    }),
    PrismaModule,
    PrismaProxyModule,
    VerificationSessionModule,
    HealthModule,
    QueueModule,
  ],
  providers: [],
})
export class AppModule {}
