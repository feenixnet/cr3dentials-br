import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { PrismaProxyModule } from 'src/prisma-proxy/prisma.module';
@Module({
  imports: [PrismaProxyModule],
  controllers: [HealthController],
})
export class HealthModule {}
