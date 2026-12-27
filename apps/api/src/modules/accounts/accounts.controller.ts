import {
  CreateAccountInput,
  createAccountSchema,
  UpdateAccountInput,
  updateAccountSchema,
} from '@ledgerflow/shared';
import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, CurrentWorkspace, Roles } from '../auth/auth.decorators';
import { AccessTokenPayload, WorkspaceContext } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WorkspaceRoleGuard } from '../auth/guards/workspace-role.guard';
import { AccountsService } from './accounts.service';

@ApiTags('accounts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceRoleGuard)
@Controller('workspaces/:workspaceId/accounts')
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @Get()
  @Roles('VIEWER', 'ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'List Chart of Accounts with cached minor-unit balances' })
  list(@Param('workspaceId') workspaceId: string) {
    return this.accountsService.list(workspaceId);
  }

  @Post()
  @Roles('ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Create a new ledger account' })
  create(
    @Param('workspaceId') workspaceId: string,
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AccessTokenPayload,
    @Body(new ZodValidationPipe(createAccountSchema)) body: CreateAccountInput,
  ) {
    return this.accountsService.create(workspaceId, ws.baseCurrency, user.sub, body);
  }

  @Get(':accountId/statement')
  @Roles('VIEWER', 'ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Get account ledger statement with running balance' })
  statement(
    @Param('workspaceId') workspaceId: string,
    @Param('accountId') accountId: string,
  ) {
    return this.accountsService.getStatement(workspaceId, accountId);
  }

  @Patch(':accountId')
  @Roles('ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Update account metadata or active state' })
  update(
    @Param('workspaceId') workspaceId: string,
    @Param('accountId') accountId: string,
    @CurrentUser() user: AccessTokenPayload,
    @Body(new ZodValidationPipe(updateAccountSchema)) body: UpdateAccountInput,
  ) {
    return this.accountsService.update(workspaceId, accountId, user.sub, body);
  }
}
