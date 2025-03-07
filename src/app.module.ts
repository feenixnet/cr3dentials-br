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
    CacheModule.registerAsync({
      isGlobal: true,
      useFactory: async () => {
        return {
          stores: [createKeyv(process.env.REDIS_URL)],
        };
      },
    }),
    PrismaModule,
    PrismaProxyModule,
    VerificationSessionModule,
    HealthModule,
  ],
  providers: [],
})
export class AppModule {}
