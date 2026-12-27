import {
  ConfirmMatchInput,
  confirmMatchSchema,
  QuickBookStatementLineInput,
  quickBookStatementLineSchema,
} from '@ledgerflow/shared';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, CurrentWorkspace, Roles } from '../auth/auth.decorators';
import { AccessTokenPayload, WorkspaceContext } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WorkspaceRoleGuard } from '../auth/guards/workspace-role.guard';
import { ReconciliationService } from './reconciliation.service';

@ApiTags('reconciliation')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceRoleGuard)
@Controller('workspaces/:workspaceId/reconciliation')
export class ReconciliationController {
  constructor(private readonly reconciliationService: ReconciliationService) {}

  @Get('sample.csv')
  @Roles('VIEWER', 'ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Download a demo CSV matching current workspace entries + edge cases' })
  async sampleCsv(
    @Param('workspaceId') workspaceId: string,
    @CurrentWorkspace() ws: WorkspaceContext,
    @Res() res: Response,
  ) {
    const csv = await this.reconciliationService.generateSampleCsv(workspaceId, ws.baseCurrency);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ledgerflow-sample-statement.csv"');
    res.send(csv);
  }

  @Get('statements')
  @Roles('VIEWER', 'ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'List imported bank statements' })
  list(@Param('workspaceId') workspaceId: string) {
    return this.reconciliationService.listStatements(workspaceId);
  }

  @Get('statements/:statementId')
  @Roles('VIEWER', 'ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Get statement rows and suggested/confirmed matches' })
  getOne(
    @Param('workspaceId') workspaceId: string,
    @Param('statementId') statementId: string,
  ) {
    return this.reconciliationService.getStatement(workspaceId, statementId);
  }

  @Post('statements')
  @Roles('ACCOUNTANT', 'OWNER')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  @ApiOperation({ summary: 'Upload a bank statement CSV for exact/fuzzy reconciliation' })
  upload(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: AccessTokenPayload,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) {
      throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Attach a CSV file field named "file"' });
    }
    return this.reconciliationService.uploadStatement(
      workspaceId,
      user.sub,
      file.originalname,
      file.buffer.toString('utf8'),
    );
  }

  @Post('lines/:lineId/confirm')
  @Roles('ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Confirm a suggested or manual match for a statement line' })
  confirm(
    @Param('workspaceId') workspaceId: string,
    @Param('lineId') lineId: string,
    @CurrentUser() user: AccessTokenPayload,
    @Body(new ZodValidationPipe(confirmMatchSchema)) body: ConfirmMatchInput,
  ) {
    return this.reconciliationService.confirmMatch(workspaceId, lineId, user.sub, body);
  }

  @Post('lines/:lineId/ignore')
  @Roles('ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Ignore an unmatched bank statement line' })
  ignore(@Param('workspaceId') workspaceId: string, @Param('lineId') lineId: string) {
    return this.reconciliationService.ignoreLine(workspaceId, lineId);
  }

  @Post('lines/:lineId/quick-book')
  @Roles('ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Create a balanced journal entry for an unrecorded bank line and match it' })
  quickBook(
    @Param('workspaceId') workspaceId: string,
    @Param('lineId') lineId: string,
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AccessTokenPayload,
    @Body(new ZodValidationPipe(quickBookStatementLineSchema)) body: QuickBookStatementLineInput,
  ) {
    return this.reconciliationService.quickBookLine(
      workspaceId,
      ws.baseCurrency,
      lineId,
      user.sub,
      body,
    );
  }
}
