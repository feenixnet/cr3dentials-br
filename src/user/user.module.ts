import { Module } from '@nestjs/common';
import { UserService } from './user.service';
import { UserController } from './user.controller';
import { PrismaProxyModule } from 'src/prisma-proxy/prisma.module';

@Module({
  imports: [PrismaProxyModule],
  controllers: [UserController],
  providers: [UserService],
})
export class UserModule {}
