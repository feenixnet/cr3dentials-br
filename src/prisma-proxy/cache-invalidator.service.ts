/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import { Inject, Injectable } from '@nestjs/common';
import { CacheKeyService } from './cache-key.service';
import { RelationManagerService } from './relation-manager.service';
import { PrismaModel } from './prisma.proxy';
import { Logger } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
@Injectable()
export class CacheInvalidatorService {
  private cacheKeys = new Map<string, any>();
  private readonly logger = new Logger(CacheInvalidatorService.name);

  constructor(
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
    private cacheKeyService: CacheKeyService,
    private relationManager: RelationManagerService,
  ) {}

  registerCacheKey(key: string, args: any) {
    this.cacheKeys.set(key, args);
  }

  containsValue(where: any, fields: string[], value: any): boolean {
    if (!where) return false;

    if (fields.some((field) => where[field] === value)) return true;

    for (const key in where) {
      const condition = where[key];
      if (typeof condition === 'object' && condition !== null) {
        if (Array.isArray(condition) && ['OR', 'AND'].includes(key)) {
          return condition.some((subWhere) =>
            this.containsValue(subWhere, fields, value),
          );
        }
        if (this.containsValue(condition, fields, value)) return true;
      }
    }
    return false;
  }

  async invalidateRelatedCache(model: PrismaModel, data: any): Promise<void> {
    await this.invalidateModelCache(model, data.id);

    // const relatedModels = this.relationManager.getRelatedModels(String(model));
    // if (!relatedModels) return;

    // await Promise.all(
    //   Array.from(relatedModels.entries()).map(
    //     async ([relatedModel, fields]) => {
    //       await this.invalidateModelCache(relatedModel as PrismaModel, data.id);

    //       await Promise.all(
    //         fields.map(async (field) => {
    //           if (data[field]) {
    //             await this.invalidateModelCache(
    //               relatedModel as PrismaModel,
    //               data[field],
    //             );
    //           }
    //         }),
    //       );
    //     },
    //   ),
    // );
  }

  async invalidateModelCache(model: PrismaModel, modelId?: any): Promise<void> {
    const modelKeys = Array.from(this.cacheKeys.entries()).filter(
      ([key, args]) => {
        const { model: keyModel } = this.cacheKeyService.parseKey(key);
        const isModelKey = keyModel === String(model);

        if (!modelId) return isModelKey;

        const where = args.where;
        if (!where) return isModelKey;

        if (where.id === modelId || where[`${String(model)}Id`] === modelId) {
          return true;
        }

        for (const clause of ['OR', 'AND']) {
          if (where[clause] && Array.isArray(where[clause])) {
            const hasMatch = where[clause].some(
              (condition: any) =>
                condition.id === modelId ||
                condition[`${String(model)}Id`] === modelId,
            );
            if (hasMatch) return true;
          }
        }

        return this.containsValue(where, ['id', `${String(model)}Id`], modelId);
      },
    );
    const keys = modelKeys.map(([key]) => key);
    await this.cacheManager.mdel(keys);
  }
}
