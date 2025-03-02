import { Module } from '@nestjs/common';
import { PrivyService } from './privy.service';
import { PrivyAuthGuard } from './privy-auth.guard';
import { PrivyStrategy } from './privy.strategy';

@Module({
  providers: [PrivyService, PrivyAuthGuard, PrivyStrategy],
  exports: [PrivyService, PrivyAuthGuard],
})
export class PrivyModule {}
