import {
  AddWorkspaceMemberInput,
  ErrorCodes,
  UpdateWorkspaceInput,
  WorkspaceRole,
} from '@ledgerflow/shared';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class WorkspacesService {
  constructor(private readonly prisma: PrismaService) {}

  private assertNotDemo(isDemo: boolean, actionLabel: string) {
    if (isDemo) {
      throw new ForbiddenException({
        code: ErrorCodes.DEMO_ACTION_FORBIDDEN,
        message: `${actionLabel} is disabled on the shared Demo workspace`,
      });
    }
  }

  async getDetails(workspaceId: string) {
    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: {
        members: {
          include: {
            user: { select: { id: true, email: true, fullName: true, isDemo: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!workspace) {
      throw new NotFoundException({ code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' });
    }

    return {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      baseCurrency: workspace.baseCurrency,
      isDemo: workspace.isDemo,
      createdAt: workspace.createdAt.toISOString(),
      members: workspace.members.map((m) => ({
        id: m.id,
        userId: m.user.id,
        email: m.user.email,
        fullName: m.user.fullName,
        isDemo: m.user.isDemo,
        role: m.role,
        joinedAt: m.createdAt.toISOString(),
      })),
    };
  }

  async updateWorkspace(
    workspaceId: string,
    actorId: string,
    isDemo: boolean,
    input: UpdateWorkspaceInput,
  ) {
    this.assertNotDemo(isDemo, 'Renaming workspace');

    const updated = await this.prisma.$transaction(async (tx) => {
      const ws = await tx.workspace.update({
        where: { id: workspaceId },
        data: { name: input.name },
      });
      await tx.auditLog.create({
        data: {
          workspaceId,
          actorId,
          action: 'workspace.updated',
          entityType: 'workspace',
          entityId: workspaceId,
          metadata: { name: input.name },
        },
      });
      return ws;
    });

    return {
      id: updated.id,
      name: updated.name,
      slug: updated.slug,
      baseCurrency: updated.baseCurrency,
      isDemo: updated.isDemo,
    };
  }

  async addMember(
    workspaceId: string,
    actorId: string,
    isDemo: boolean,
    input: AddWorkspaceMemberInput,
  ) {
    this.assertNotDemo(isDemo, 'Inviting members');

    const targetUser = await this.prisma.user.findUnique({
      where: { email: input.email.toLowerCase() },
    });
    if (!targetUser) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'No registered user found with that email',
      });
    }

    const existing = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: targetUser.id } },
    });
    if (existing) {
      throw new ConflictException({
        code: 'MEMBER_ALREADY_EXISTS',
        message: 'User is already a member of this workspace',
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const member = await tx.workspaceMember.create({
        data: {
          workspaceId,
          userId: targetUser.id,
          role: input.role,
        },
      });
      await tx.auditLog.create({
        data: {
          workspaceId,
          actorId,
          action: 'workspace.member_added',
          entityType: 'workspace_member',
          entityId: member.id,
          metadata: { email: targetUser.email, role: input.role },
        },
      });
      return member;
    });

    return {
      id: created.id,
      userId: targetUser.id,
      email: targetUser.email,
      fullName: targetUser.fullName,
      role: created.role,
    };
  }

  async updateMemberRole(
    workspaceId: string,
    memberId: string,
    actorId: string,
    isDemo: boolean,
    role: WorkspaceRole,
  ) {
    this.assertNotDemo(isDemo, 'Changing member roles');

    const member = await this.prisma.workspaceMember.findFirst({
      where: { id: memberId, workspaceId },
    });
    if (!member) {
      throw new NotFoundException({ code: 'MEMBER_NOT_FOUND', message: 'Member not found' });
    }

    if (member.role === 'OWNER' && role !== 'OWNER') {
      const ownerCount = await this.prisma.workspaceMember.count({
        where: { workspaceId, role: 'OWNER' },
      });
      if (ownerCount <= 1) {
        throw new BadRequestException({
          code: 'LAST_OWNER_PROTECTED',
          message: 'Cannot demote the last OWNER of a workspace',
        });
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.workspaceMember.update({
        where: { id: memberId },
        data: { role },
      });
      await tx.auditLog.create({
        data: {
          workspaceId,
          actorId,
          action: 'workspace.member_role_updated',
          entityType: 'workspace_member',
          entityId: memberId,
          metadata: { from: member.role, to: role },
        },
      });
      return row;
    });

    return { id: updated.id, role: updated.role };
  }

  async removeMember(workspaceId: string, memberId: string, actorId: string, isDemo: boolean) {
    this.assertNotDemo(isDemo, 'Removing members');

    const member = await this.prisma.workspaceMember.findFirst({
      where: { id: memberId, workspaceId },
    });
    if (!member) {
      throw new NotFoundException({ code: 'MEMBER_NOT_FOUND', message: 'Member not found' });
    }

    if (member.role === 'OWNER') {
      const ownerCount = await this.prisma.workspaceMember.count({
        where: { workspaceId, role: 'OWNER' },
      });
      if (ownerCount <= 1) {
        throw new BadRequestException({
          code: 'LAST_OWNER_PROTECTED',
          message: 'Cannot remove the last OWNER of a workspace',
        });
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.workspaceMember.delete({ where: { id: memberId } });
      await tx.auditLog.create({
        data: {
          workspaceId,
          actorId,
          action: 'workspace.member_removed',
          entityType: 'workspace_member',
          entityId: memberId,
        },
      });
    });

    return { deleted: true, id: memberId };
  }
}
