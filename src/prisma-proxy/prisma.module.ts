import { Module } from '@nestjs/common';
import { PrismaCacheProxy } from './prisma.proxy';
import { PrismaService } from './prisma.service';
import { CacheInvalidatorService } from './cache-invalidator.service';
import { CacheKeyService } from './cache-key.service';
import { RelationManagerService } from './relation-manager.service';
@Module({
  imports: [],
  providers: [
    PrismaService,
    PrismaCacheProxy,
    CacheKeyService,
    CacheInvalidatorService,
    RelationManagerService,
  ],
  exports: [PrismaService, PrismaCacheProxy],
})
export class PrismaProxyModule {}
