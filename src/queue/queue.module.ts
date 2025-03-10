import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { EmailModule } from '../email/email.module';
import { EmailProcessor } from './processors/email.processor';

@Module({
  imports: [
    EmailModule.forRoot({
      apiKey: process.env.RESEND_API_KEY!,
    }),
    BullModule.forRootAsync({
      imports: [ConfigModule, EmailModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        redis: {
          host: configService.get('REDIS_HOST'),
          port: configService.get('REDIS_PORT'),
          maxRetriesPerRequest: 3,
          connectTimeout: 15000,
          enableReadyCheck: false,
          retryStrategy: (times) => {
            const delay = Math.min(times * 200, 2000);
            return delay;
          },
        },
        defaultJobOptions: {
          attempts: 3,
          removeOnComplete: true,
          removeOnFail: true,
        },
      }),
    }),
    BullModule.registerQueue({
      name: 'email',
      limiter: {
        max: 50,
        duration: 60000,
      },
    }),
  ],
  providers: [EmailProcessor],
  exports: [BullModule],
})
export class QueueModule {}
