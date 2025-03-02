/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-custom';
import { Request } from 'express';
import { PrivyService } from './privy.service';

@Injectable()
export class PrivyStrategy extends PassportStrategy(Strategy, 'privy') {
  private readonly logger = new Logger(PrivyStrategy.name);

  constructor(private readonly privyService: PrivyService) {
    super();
  }

  async validate(req: Request): Promise<any> {
    try {
      // Extract token from Authorization header or from query params
      const token = this.extractTokenFromRequest(req);

      if (!token) {
        throw new UnauthorizedException('No authentication token provided');
      }

      const user = await this.privyService.verifyToken(token);

      if (!user) {
        throw new UnauthorizedException('Invalid token');
      }

      return user;
    } catch (error) {
      this.logger.error(`Authentication failed: ${error.message}`);
      throw new UnauthorizedException('Authentication failed');
    }
  }

  private extractTokenFromRequest(req: Request): string | null {
    // Try to extract from Authorization header
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.substring(7);
    }

    // Try to extract from query parameters
    if (req.query.token) {
      return req.query.token as string;
    }

    // Try to extract from cookies
    if (req.cookies && req.cookies.privy_token) {
      return req.cookies.privy_token as string;
    }

    return null;
  }
}
