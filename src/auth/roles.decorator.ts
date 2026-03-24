import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

/** Attach required roles to a controller or handler. */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
