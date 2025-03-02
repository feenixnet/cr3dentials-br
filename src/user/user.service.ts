import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaCacheProxy, ProxyMethods } from 'src/prisma-proxy/prisma.proxy';
import { User } from '@prisma/client';
@Injectable()
export class UserService {
  private userProxy: ProxyMethods<'user'>;

  constructor(private cacheProxy: PrismaCacheProxy) {
    this.userProxy = this.cacheProxy.createProxy('user');
  }

  async findMe(userId: string): Promise<User> {
    const user = await this.userProxy.findUnique({
      where: {
        id: userId,
      },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }
}
