import { Module } from '@nestjs/common';
import { PrismaCacheProxy } from './prisma.proxy';
import { CacheModule } from 'src/cache/cache.module';
import { CacheService } from 'src/cache/cache.service';
import { PrismaService } from './prisma.service';
import { CacheInvalidatorService } from './cache-invalidator.service';
import { CacheKeyService } from './cache-key.service';
import { RelationManagerService } from './relation-manager.service';
@Module({
  imports: [CacheModule],
  providers: [
    PrismaService,
    PrismaCacheProxy,
    CacheService,
    CacheKeyService,
    CacheInvalidatorService,
    RelationManagerService,
  ],
  exports: [PrismaService, PrismaCacheProxy],
})
export class PrismaProxyModule {}
