import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WorkspaceRoleGuard } from '../auth/guards/workspace-role.guard';
import { AnalyticsService } from './analytics.service';

@ApiTags('analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceRoleGuard)
@Controller('workspaces/:workspaceId/analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview')
  @Roles('VIEWER', 'ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Dashboard KPIs, 6-month cashflow, and expense breakdown' })
  overview(@Param('workspaceId') workspaceId: string) {
    return this.analyticsService.getOverview(workspaceId);
  }

  @Get('trial-balance')
  @Roles('VIEWER', 'ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Verify global ledger balance (SUM DEBIT == SUM CREDIT)' })
  trialBalance(@Param('workspaceId') workspaceId: string) {
    return this.analyticsService.getTrialBalance(workspaceId);
  }

  @Get('pnl')
  @Roles('VIEWER', 'ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Profit & Loss summary over an optional date range' })
  pnl(
    @Param('workspaceId') workspaceId: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    return this.analyticsService.getProfitAndLoss(workspaceId, fromDate, toDate);
  }
}
