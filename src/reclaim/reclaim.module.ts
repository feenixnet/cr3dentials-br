import { DynamicModule, Module } from '@nestjs/common';
import { ReclaimService } from './reclaim.service';
import { ReclaimController } from './reclaim.controller';
import { ReclaimConfig } from './reclaim.config';
import { PrismaProxyModule } from '../prisma-proxy/prisma.module';
import { ConfigModule } from '@nestjs/config';
export interface ReclaimModuleOptions {
  reclaimNodeUrl?: string;
  callbackUrl: string;
}

@Module({})
export class ReclaimModule {
  static register(config: ReclaimConfig): DynamicModule {
    return {
      module: ReclaimModule,
      providers: [
        {
          provide: 'RECLAIM_CONFIG',
          useValue: config,
        },
        ReclaimService,
      ],
      imports: [PrismaProxyModule, ConfigModule],
      controllers: [ReclaimController],
      exports: [ReclaimService],
    };
  }
}
