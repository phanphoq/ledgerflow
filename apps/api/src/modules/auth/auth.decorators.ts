import { WorkspaceRole } from '@ledgerflow/shared';
import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { AccessTokenPayload, AuthenticatedRequest, WorkspaceContext } from './auth.types';

export const ROLES_KEY = 'ledgerflow:roles';

export const Roles = (...roles: WorkspaceRole[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AccessTokenPayload => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return req.user;
  },
);

export const CurrentWorkspace = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): WorkspaceContext | undefined => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return req.workspace;
  },
);
