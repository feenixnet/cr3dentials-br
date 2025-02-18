import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ReclaimModule } from './reclaim/reclaim.module';
import { ConfigModule } from '@nestjs/config';
import { validate } from 'class-validator';
import { reclaimConfig } from './config/reclaim.config';

@Module({
  imports: [
    ConfigModule.forRoot({
      validate,
      load: [reclaimConfig],
      isGlobal: true,
    }),
    ReclaimModule.register({
      appId: process.env.RECLAIM_APP_ID!,
      appSecret: process.env.RECLAIM_APP_SECRET!,
      providers: reclaimConfig().providers,
      callbackUrl: process.env.RECLAIM_CALLBACK_URL!,
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
