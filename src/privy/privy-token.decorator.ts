import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const PrivyToken = createParamDecorator(
  (data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return request.cookies['privy-token'];
  },
);
