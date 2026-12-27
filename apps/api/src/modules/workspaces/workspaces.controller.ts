import {
  AddWorkspaceMemberInput,
  addWorkspaceMemberSchema,
  UpdateWorkspaceInput,
  updateWorkspaceSchema,
  UpdateWorkspaceMemberRoleInput,
  updateWorkspaceMemberRoleSchema,
} from '@ledgerflow/shared';
import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, CurrentWorkspace, Roles } from '../auth/auth.decorators';
import { AccessTokenPayload, WorkspaceContext } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WorkspaceRoleGuard } from '../auth/guards/workspace-role.guard';
import { WorkspacesService } from './workspaces.service';

@ApiTags('workspaces')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceRoleGuard)
@Controller('workspaces/:workspaceId')
export class WorkspacesController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  @Get()
  @Roles('VIEWER', 'ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Get workspace metadata and member list' })
  getDetails(@Param('workspaceId') workspaceId: string) {
    return this.workspacesService.getDetails(workspaceId);
  }

  @Patch()
  @Roles('OWNER')
  @ApiOperation({ summary: 'Update workspace name (disabled on demo sandbox)' })
  update(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: AccessTokenPayload,
    @CurrentWorkspace() ws: WorkspaceContext,
    @Body(new ZodValidationPipe(updateWorkspaceSchema)) body: UpdateWorkspaceInput,
  ) {
    return this.workspacesService.updateWorkspace(workspaceId, user.sub, ws.isDemo, body);
  }

  @Post('members')
  @Roles('OWNER')
  @ApiOperation({ summary: 'Add an existing registered user to this workspace' })
  addMember(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: AccessTokenPayload,
    @CurrentWorkspace() ws: WorkspaceContext,
    @Body(new ZodValidationPipe(addWorkspaceMemberSchema)) body: AddWorkspaceMemberInput,
  ) {
    return this.workspacesService.addMember(workspaceId, user.sub, ws.isDemo, body);
  }

  @Patch('members/:memberId')
  @Roles('OWNER')
  @ApiOperation({ summary: 'Update a workspace member role' })
  updateRole(
    @Param('workspaceId') workspaceId: string,
    @Param('memberId') memberId: string,
    @CurrentUser() user: AccessTokenPayload,
    @CurrentWorkspace() ws: WorkspaceContext,
    @Body(new ZodValidationPipe(updateWorkspaceMemberRoleSchema))
    body: UpdateWorkspaceMemberRoleInput,
  ) {
    return this.workspacesService.updateMemberRole(
      workspaceId,
      memberId,
      user.sub,
      ws.isDemo,
      body.role,
    );
  }

  @Delete('members/:memberId')
  @Roles('OWNER')
  @ApiOperation({ summary: 'Remove a member from this workspace' })
  removeMember(
    @Param('workspaceId') workspaceId: string,
    @Param('memberId') memberId: string,
    @CurrentUser() user: AccessTokenPayload,
    @CurrentWorkspace() ws: WorkspaceContext,
  ) {
    return this.workspacesService.removeMember(workspaceId, memberId, user.sub, ws.isDemo);
  }
}
