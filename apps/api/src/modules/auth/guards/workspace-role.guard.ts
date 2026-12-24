import { ErrorCodes, WorkspaceRole } from '@ledgerflow/shared';
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { ROLES_KEY } from '../auth.decorators';
import { AuthenticatedRequest } from '../auth.types';

const ROLE_RANK: Record<WorkspaceRole, number> = {
  VIEWER: 1,
  ACCOUNTANT: 2,
  OWNER: 3,
};

@Injectable()
export class WorkspaceRoleGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const rawWorkspaceId = req.params?.workspaceId;
    const workspaceId = Array.isArray(rawWorkspaceId) ? rawWorkspaceId[0] : rawWorkspaceId;
    const userId = req.user?.sub;

    if (!workspaceId || !userId) {
      throw new ForbiddenException({
        code: ErrorCodes.WORKSPACE_ACCESS_DENIED,
        message: 'Workspace membership could not be verified',
      });
    }

    const membership = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      include: { workspace: { select: { baseCurrency: true, isDemo: true } } },
    });

    if (!membership) {
      throw new ForbiddenException({
        code: ErrorCodes.WORKSPACE_ACCESS_DENIED,
        message: 'You do not have access to this workspace',
      });
    }

    const requiredRoles = this.reflector.getAllAndOverride<WorkspaceRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requiredRoles && requiredRoles.length > 0) {
      const userRank = ROLE_RANK[membership.role];
      const minRequired = Math.min(...requiredRoles.map((r) => ROLE_RANK[r]));
      if (userRank < minRequired) {
        throw new ForbiddenException({
          code: ErrorCodes.WORKSPACE_ACCESS_DENIED,
          message: `Insufficient role: requires ${requiredRoles.join(' or ')}`,
        });
      }
    }

    req.workspace = {
      workspaceId,
      role: membership.role,
      baseCurrency: membership.workspace.baseCurrency,
      isDemo: membership.workspace.isDemo,
    };

    return true;
  }
}
