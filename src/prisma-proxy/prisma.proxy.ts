/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { Injectable, Logger } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { PrismaClient } from '@prisma/client';
import { CacheKeyService } from './cache-key.service';
import { CacheInvalidatorService } from './cache-invalidator.service';
import { PrismaService } from './prisma.service';

export type PrismaModel = keyof PrismaClient;

type GetDelegate<T extends PrismaModel> = PrismaClient[T];

export type CacheableMethod =
  | 'findUnique'
  | 'findFirst'
  | 'findMany'
  | 'count'
  | 'aggregate'
  | 'groupBy';

export type MutationMethod =
  | 'create'
  | 'update'
  | 'delete'
  | 'updateMany'
  | 'upsert';

export type ModelMethod = CacheableMethod | MutationMethod;

// Type guard for delegate methods
type DelegateMethodType<T, M extends string> = T[M & keyof T] extends (
  ...args: any[]
) => any
  ? T[M & keyof T]
  : never;

// Type for proxy methods with proper inference
export type ProxyMethods<T extends PrismaModel> = {
  [M in ModelMethod & keyof GetDelegate<T>]: DelegateMethodType<
    GetDelegate<T>,
    M
  > extends never
    ? never
    : M extends CacheableMethod
      ? (
          args: Parameters<DelegateMethodType<GetDelegate<T>, M>>[0],
          ttl?: number,
        ) => ReturnType<DelegateMethodType<GetDelegate<T>, M>>
      : (
          args: Parameters<DelegateMethodType<GetDelegate<T>, M>>[0],
        ) => ReturnType<DelegateMethodType<GetDelegate<T>, M>>;
};

@Injectable()
export class PrismaCacheProxy {
  private readonly TTL = 5 * 60 * 1000;

  constructor(
    private readonly prismaService: PrismaService,
    private cacheService: CacheService,
    private readonly cacheKeyService: CacheKeyService,
    private readonly cacheInvalidator: CacheInvalidatorService,
  ) {}

  createProxy<T extends PrismaModel>(model: T): ProxyMethods<T> {
    const delegate = this.prismaService[model] as GetDelegate<T>;
    const proxy = {} as ProxyMethods<T>;

    // Use the types you've already defined
    const cacheableMethods: CacheableMethod[] = [
      'findUnique',
      'findFirst',
      'findMany',
      'count',
      'aggregate',
      'groupBy',
    ];

    const mutationMethods: MutationMethod[] = [
      'create',
      'update',
      'delete',
      'updateMany',
      'upsert',
    ];

    // Add cacheable methods to proxy if they exist on the delegate
    for (const methodName of cacheableMethods) {
      if (typeof delegate[methodName as keyof typeof delegate] === 'function') {
        proxy[methodName as keyof ProxyMethods<T>] = this.createCacheableMethod(
          model,
          methodName as CacheableMethod & keyof GetDelegate<T>,
          delegate,
        ) as any; // Type assertion to fix the type compatibility issue
      }
    }

    // Add mutation methods to proxy if they exist on the delegate
    for (const mutationMethodName of mutationMethods) {
      if (
        typeof delegate[mutationMethodName as keyof typeof delegate] ===
        'function'
      ) {
        proxy[mutationMethodName as keyof ProxyMethods<T>] =
          this.createMutationMethod(
            model,
            mutationMethodName as MutationMethod & keyof GetDelegate<T>,
            delegate,
          ) as any;
      }
    }

    return proxy;
  }

  private isCacheableMethod(method: string): method is CacheableMethod {
    return [
      'findUnique',
      'findFirst',
      'findMany',
      'count',
      'aggregate',
      'groupBy',
    ].includes(method);
  }

  private isMutationMethod(method: string): method is MutationMethod {
    return ['create', 'update', 'delete', 'updateMany', 'upsert'].includes(
      method,
    );
  }

  private createCacheableMethod<
    T extends PrismaModel,
    M extends CacheableMethod & keyof GetDelegate<T>,
  >(model: T, methodName: M, delegate: GetDelegate<T>) {
    return async (
      args: Parameters<DelegateMethodType<GetDelegate<T>, M>>[0],
      ttl: number = this.TTL,
    ): Promise<ReturnType<DelegateMethodType<GetDelegate<T>, M>>> => {
      const cacheKey = this.cacheKeyService.generateKey({
        model: String(model),
        method: methodName,
        args,
      });

      const cached = await this.cacheService.get(cacheKey);
      if (cached) {
        Logger.log(`Cache hit for ${cacheKey}`);
        return cached as Awaited<
          ReturnType<DelegateMethodType<GetDelegate<T>, M>>
        >;
      }

      const method = delegate[methodName] as DelegateMethodType<
        GetDelegate<T>,
        M
      >;
      const result = await method(args);

      if (result) {
        await this.cacheService.set(cacheKey, result, ttl);
        this.cacheInvalidator.registerCacheKey(cacheKey, args);
      }

      return result;
    };
  }

  private createMutationMethod<
    T extends PrismaModel,
    M extends MutationMethod & keyof GetDelegate<T>,
  >(model: T, methodName: M, delegate: GetDelegate<T>) {
    return async (
      args: Parameters<DelegateMethodType<GetDelegate<T>, M>>[0],
    ): Promise<ReturnType<DelegateMethodType<GetDelegate<T>, M>>> => {
      const method = delegate[methodName] as DelegateMethodType<
        GetDelegate<T>,
        M
      >;
      const result = await method(args);
      await this.cacheInvalidator.invalidateRelatedCache(model, result);
      return result;
    };
  }
}
