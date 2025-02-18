import { DynamicModule, Module } from '@nestjs/common';
import { ReclaimService } from './reclaim.service';
import { ReclaimController } from './reclaim.controller';
import { ReclaimConfig } from './reclaim.config';

export interface ReclaimModuleOptions {
  reclaimNodeUrl?: string;
  callbackUrl: string;
}

@Module({
  controllers: [ReclaimController],
  providers: [ReclaimService],
})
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
      controllers: [ReclaimController],
      exports: [ReclaimService],
    };
  }
}
