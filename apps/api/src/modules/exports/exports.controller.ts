import { Controller, Get, Param, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { Roles } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WorkspaceRoleGuard } from '../auth/guards/workspace-role.guard';
import { ExportsService } from './exports.service';

@ApiTags('exports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceRoleGuard)
@Controller('workspaces/:workspaceId/exports')
export class ExportsController {
  constructor(private readonly exportsService: ExportsService) {}

  @Get('ledger.csv')
  @Roles('VIEWER', 'ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Download workspace ledger entries as CSV' })
  async ledgerCsv(@Param('workspaceId') workspaceId: string, @Res() res: Response) {
    const csv = await this.exportsService.exportLedgerCsv(workspaceId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ledgerflow-ledger.csv"');
    res.send(csv);
  }

  @Get('trial-balance.csv')
  @Roles('VIEWER', 'ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Download trial balance report as CSV' })
  async trialBalanceCsv(@Param('workspaceId') workspaceId: string, @Res() res: Response) {
    const csv = await this.exportsService.exportTrialBalanceCsv(workspaceId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ledgerflow-trial-balance.csv"');
    res.send(csv);
  }
}
