import { CreateBudgetInput, createBudgetSchema } from '@ledgerflow/shared';
import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, Roles } from '../auth/auth.decorators';
import { AccessTokenPayload } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WorkspaceRoleGuard } from '../auth/guards/workspace-role.guard';
import { BudgetsService } from './budgets.service';

@ApiTags('budgets')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceRoleGuard)
@Controller('workspaces/:workspaceId/budgets')
export class BudgetsController {
  constructor(private readonly budgetsService: BudgetsService) {}

  @Get()
  @Roles('VIEWER', 'ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'List budgets with real-time spent amounts and threshold alerts' })
  list(@Param('workspaceId') workspaceId: string) {
    return this.budgetsService.list(workspaceId);
  }

  @Post()
  @Roles('ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Create or update a monthly/quarterly expense budget' })
  create(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: AccessTokenPayload,
    @Body(new ZodValidationPipe(createBudgetSchema)) body: CreateBudgetInput,
  ) {
    return this.budgetsService.create(workspaceId, user.sub, body);
  }
}
