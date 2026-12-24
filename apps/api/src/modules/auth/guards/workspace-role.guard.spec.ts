import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { AuthenticatedRequest } from '../auth.types';
import { WorkspaceRoleGuard } from './workspace-role.guard';

function makeContext(req: Partial<AuthenticatedRequest>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

describe('WorkspaceRoleGuard', () => {
  const mockPrisma = {
    workspaceMember: {
      findUnique: jest.fn(),
    },
  };
  const mockReflector = {
    getAllAndOverride: jest.fn(),
  };

  let guard: WorkspaceRoleGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    guard = new WorkspaceRoleGuard(
      mockPrisma as unknown as PrismaService,
      mockReflector as unknown as Reflector,
    );
  });

  it('denies cross-tenant access when user is not a workspace member', async () => {
    mockPrisma.workspaceMember.findUnique.mockResolvedValue(null);
    const req: Partial<AuthenticatedRequest> = {
      params: { workspaceId: 'ws-other' },
      user: { sub: 'u1', email: 'a@b.com', fullName: 'A', isDemo: false },
    };

    await expect(guard.canActivate(makeContext(req))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('denies VIEWER when ACCOUNTANT or OWNER role is required', async () => {
    mockPrisma.workspaceMember.findUnique.mockResolvedValue({
      role: 'VIEWER',
      workspace: { baseCurrency: 'VND', isDemo: false },
    });
    mockReflector.getAllAndOverride.mockReturnValue(['ACCOUNTANT', 'OWNER']);
    const req: Partial<AuthenticatedRequest> = {
      params: { workspaceId: 'ws-1' },
      user: { sub: 'u1', email: 'a@b.com', fullName: 'A', isDemo: false },
    };

    await expect(guard.canActivate(makeContext(req))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows ACCOUNTANT when ACCOUNTANT or OWNER is required and attaches workspace context', async () => {
    mockPrisma.workspaceMember.findUnique.mockResolvedValue({
      role: 'ACCOUNTANT',
      workspace: { baseCurrency: 'VND', isDemo: true },
    });
    mockReflector.getAllAndOverride.mockReturnValue(['ACCOUNTANT', 'OWNER']);
    const req: Partial<AuthenticatedRequest> = {
      params: { workspaceId: 'ws-demo' },
      user: { sub: 'u1', email: 'a@b.com', fullName: 'A', isDemo: true },
    };

    await expect(guard.canActivate(makeContext(req))).resolves.toBe(true);
    expect(req.workspace).toEqual({
      workspaceId: 'ws-demo',
      role: 'ACCOUNTANT',
      baseCurrency: 'VND',
      isDemo: true,
    });
  });
});
