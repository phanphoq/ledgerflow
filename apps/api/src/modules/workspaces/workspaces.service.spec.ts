import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { WorkspacesService } from './workspaces.service';

describe('WorkspacesService', () => {
  const mockPrisma = {
    workspaceMember: {
      findFirst: jest.fn(),
      count: jest.fn(),
    },
  };

  let service: WorkspacesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new WorkspacesService(mockPrisma as unknown as PrismaService);
  });

  it('blocks destructive member changes on the shared demo workspace', async () => {
    await expect(
      service.addMember('ws-demo', 'u1', true, {
        email: 'hacker@example.com',
        role: 'OWNER',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(service.removeMember('ws-demo', 'm1', 'u1', true)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('protects the last OWNER from demotion or removal', async () => {
    mockPrisma.workspaceMember.findFirst.mockResolvedValue({
      id: 'm-owner',
      workspaceId: 'ws-1',
      role: 'OWNER',
    });
    mockPrisma.workspaceMember.count.mockResolvedValue(1);

    await expect(
      service.updateMemberRole('ws-1', 'm-owner', 'u1', false, 'VIEWER'),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(service.removeMember('ws-1', 'm-owner', 'u1', false)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
