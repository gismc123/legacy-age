import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { ROLES_KEY } from './roles.decorator';

/**
 * RolesGuard — Phase 9.1
 *
 * Must be applied AFTER JwtGuard so that request.player is already populated.
 * Returns true if no roles are required, or if the authenticated player's role
 * is included in the required roles list.
 *
 * HTTP 403 is thrown when a valid JWT is present but the role is insufficient.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles =
      this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    if (requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const user = request.player;

    if (!user?.role || !requiredRoles.includes(user.role)) {
      throw new ForbiddenException("This endpoint requires the 'admin' role.");
    }

    return true;
  }
}
