import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';
import { JwtPayload } from './jwt.guard';

export const CurrentPlayer = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): JwtPayload => {
    const request = ctx.switchToHttp().getRequest<Request>();
    // JwtGuard always sets request.player before this decorator is reached
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return request.player!;
  },
);
