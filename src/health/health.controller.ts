import { Controller, Get } from '@nestjs/common';
import { PrismaCacheProxy, ProxyMethods } from 'src/prisma-proxy/prisma.proxy';

@Controller('health')
export class HealthController {
  @Get()
  check() {
    return 'ok';
  }
}
