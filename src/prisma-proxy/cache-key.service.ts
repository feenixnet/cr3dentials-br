import { Injectable } from '@nestjs/common';
export interface CacheKey {
  model: string;
  method: string;
  args: unknown;
}

@Injectable()
export class CacheKeyService {
  generateKey({ model, method, args }: CacheKey): string {
    return `${String(model)}_${method}_${JSON.stringify(args)}`;
  }

  parseKey(key: string): { model: string; method: string } {
    const [model, method] = key.split('_');
    return { model, method };
  }
}
