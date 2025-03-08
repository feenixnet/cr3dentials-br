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

  async findProver(userId: string, search: string) {
    const users = await this.userProxy.findMany({
      where: {
        OR: [
          { walletAddress: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
          { phoneNumber: { contains: search, mode: 'insensitive' } },
        ],
        NOT: {
          id: userId,
        },
        verifierSessions: {
          some: {
            requesterId: userId,
          },
        },
      },
    });
    return users;
  }
}
