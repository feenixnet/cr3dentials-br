/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import { Inject, Injectable } from '@nestjs/common';
import { Cacheable } from 'cacheable';
@Injectable()
export class CacheService {
  constructor(
    @Inject('CACHE_INSTANCE') private readonly cacheManager: Cacheable,
  ) {}

  /**
   * Set cache
   * @param key
   * @param value
   * @param ttl
   */
  async set(key: string, value: any, ttl: number = 1000) {
    return await this.cacheManager.set(key, value, ttl);
  }

  /**
   * Get cache by key
   * @param key
   */
  async get(key: string): Promise<any> {
    try {
      const result = await this.cacheManager.get(key);

      if (typeof result === 'string') {
        return JSON.parse(result);
      }
      return result;
    } catch (error) {
      console.error(error);
      return null;
    }
  }

  async del(key: string) {
    return await this.cacheManager.delete(key);
  }
}
