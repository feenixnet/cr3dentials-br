/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cache } from 'cache-manager';
import { CacheKeyService } from './cache-key.service';
import { PrismaModel } from './prisma.proxy';
import { RelationManagerService } from './relation-manager.service';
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
    this.logger.debug(
      `Invalidating cache for ${String(model)} with ID ${data.id}`,
    );

    // Invalidate the primary entity cache
    await this.invalidateModelCache(model, data.id);

    const relatedModels = this.relationManager.getRelatedModels(String(model));
    if (!relatedModels) return;
    await Promise.all(
      Array.from(relatedModels.entries()).map(
        async ([relatedModel, fields]) => {
          const relatedModelStr = relatedModel as PrismaModel;

          // Only invalidate specific relation fields that exist in the data
          await Promise.all(
            fields
              .filter(
                (field) => data[field] !== undefined && data[field] !== null,
              )
              .map(async (field) => {
                this.logger.debug(
                  `Invalidating related model ${relatedModelStr.toString()} with field ${field}=${data[field]}`,
                );
                await this.invalidateModelCache(relatedModelStr, data[field]);
              }),
          );
        },
      ),
    );

    // Get models that depend on the current model
    const dependentModels = this.relationManager.getDependentModels(
      String(model),
    );

    // Invalidate cache for dependent models that reference this entity
    await Promise.all(
      dependentModels.map(async ([dependentModel, fields]) => {
        // Invalidate cache for queries that might reference this entity
        this.logger.debug(
          `Invalidating dependent model ${dependentModel} referencing ${String(model)}:${data.id}`,
        );
        await this.invalidateReferencingQueries(
          dependentModel as PrismaModel,
          fields,
          data.id,
        );
      }),
    );
  }

  async invalidateModelCache(model: PrismaModel, modelId?: any): Promise<void> {
    if (!modelId) {
      this.logger.debug(`Invalidating all cache for model ${String(model)}`);
      await this.invalidateAllModelCache(model);
      return;
    }

    const keysToInvalidate = Array.from(this.cacheKeys.entries())
      .filter(([key, args]) => {
        const { model: keyModel } = this.cacheKeyService.parseKey(key);

        // Check if the key belongs to the target model
        if (keyModel !== String(model)) return false;

        const where = args.where;
        if (!where) return false;

        // Check for direct ID match
        if (where.id === modelId || where[`${String(model)}Id`] === modelId) {
          return true;
        }

        // Check for ID in logical operators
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

        // Check for ID in any nested conditions
        return this.containsValue(where, ['id', `${String(model)}Id`], modelId);
      })
      .map(([key]) => key);

    if (keysToInvalidate.length > 0) {
      this.logger.debug(
        `Invalidating ${keysToInvalidate.length} cache keys for ${String(model)}:${modelId}`,
      );
      await this.cacheManager.mdel(keysToInvalidate);

      // Clean up the registered keys
      keysToInvalidate.forEach((key) => this.cacheKeys.delete(key));
    }
  }

  /**
   * Invalidates all cache for a specific model
   */
  async invalidateAllModelCache(model: PrismaModel): Promise<void> {
    const keysToInvalidate = Array.from(this.cacheKeys.entries())
      .filter(([key]) => {
        const { model: keyModel } = this.cacheKeyService.parseKey(key);
        return keyModel === String(model);
      })
      .map(([key]) => key);

    if (keysToInvalidate.length > 0) {
      this.logger.debug(
        `Invalidating all ${keysToInvalidate.length} cache keys for model ${String(model)}`,
      );
      await this.cacheManager.mdel(keysToInvalidate);

      // Clean up the registered keys
      keysToInvalidate.forEach((key) => this.cacheKeys.delete(key));
    }
  }

  /**
   * Invalidates queries that might reference an entity through a relation
   */
  async invalidateReferencingQueries(
    model: PrismaModel,
    relationFields: string[],
    referencedId: any,
  ): Promise<void> {
    const keysToInvalidate = Array.from(this.cacheKeys.entries())
      .filter(([key, args]) => {
        const { model: keyModel } = this.cacheKeyService.parseKey(key);
        if (keyModel !== String(model)) return false;

        const where = args.where;
        if (!where) return false;

        // Check if the query includes any of the relation fields
        return relationFields.some((field) => {
          const fieldName = field.endsWith('Id') ? field : `${field}Id`;
          return this.containsValue(where, [fieldName], referencedId);
        });
      })
      .map(([key]) => key);

    if (keysToInvalidate.length > 0) {
      this.logger.debug(
        `Invalidating ${keysToInvalidate.length} referencing queries for ${String(model)}`,
      );
      await this.cacheManager.mdel(keysToInvalidate);

      // Clean up the registered keys
      keysToInvalidate.forEach((key) => this.cacheKeys.delete(key));
    }
  }
}
