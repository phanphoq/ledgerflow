import {
  CreateJournalEntryInput,
  createJournalEntrySchema,
  ReverseEntryInput,
  reverseEntrySchema,
} from '@ledgerflow/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CurrentUser, CurrentWorkspace, Roles } from '../auth/auth.decorators';
import { AccessTokenPayload, WorkspaceContext } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WorkspaceRoleGuard } from '../auth/guards/workspace-role.guard';
import { LedgerService } from './ledger.service';

@ApiTags('ledger')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceRoleGuard)
@Controller('workspaces/:workspaceId/journal-entries')
export class LedgerController {
  constructor(private readonly ledgerService: LedgerService) {}

  @Get()
  @Roles('VIEWER', 'ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'List journal entries with filtering and pagination' })
  list(
    @Param('workspaceId') workspaceId: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.ledgerService.listEntries(workspaceId, {
      status,
      search,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 25,
    });
  }

  @Get(':entryId')
  @Roles('VIEWER', 'ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Get a single journal entry and its lines' })
  getOne(@Param('workspaceId') workspaceId: string, @Param('entryId') entryId: string) {
    return this.ledgerService.getEntry(workspaceId, entryId);
  }

  @Post()
  @Roles('ACCOUNTANT', 'OWNER')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Unique client-generated key (8–128 chars) preventing duplicate posting',
  })
  @ApiOperation({ summary: 'Create (and optionally post) a balanced double-entry journal' })
  async create(
    @Param('workspaceId') workspaceId: string,
    @CurrentWorkspace() ws: WorkspaceContext,
    @CurrentUser() user: AccessTokenPayload,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(createJournalEntrySchema)) body: CreateJournalEntryInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.ledgerService.createEntry(
      workspaceId,
      ws.baseCurrency,
      user.sub,
      body,
      idempotencyKey,
    );
    res.status(result.replayed ? 200 : 201);
    if (result.replayed) {
      res.setHeader('Idempotency-Replayed', 'true');
    }
    return result.entry;
  }

  @Post(':entryId/post')
  @Roles('ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Post an existing balanced DRAFT journal entry' })
  postDraft(
    @Param('workspaceId') workspaceId: string,
    @Param('entryId') entryId: string,
    @CurrentUser() user: AccessTokenPayload,
  ) {
    return this.ledgerService.postDraft(workspaceId, entryId, user.sub);
  }

  @Delete(':entryId')
  @Roles('ACCOUNTANT', 'OWNER')
  @ApiOperation({ summary: 'Delete a DRAFT journal entry (POSTED entries are immutable)' })
  deleteDraft(
    @Param('workspaceId') workspaceId: string,
    @Param('entryId') entryId: string,
    @CurrentUser() user: AccessTokenPayload,
  ) {
    return this.ledgerService.deleteDraft(workspaceId, entryId, user.sub);
  }

  @Post(':entryId/reverse')
  @Roles('ACCOUNTANT', 'OWNER')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Reverse an immutable POSTED journal entry' })
  async reverse(
    @Param('workspaceId') workspaceId: string,
    @Param('entryId') entryId: string,
    @CurrentUser() user: AccessTokenPayload,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(reverseEntrySchema)) body: ReverseEntryInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.ledgerService.reverseEntry(
      workspaceId,
      entryId,
      user.sub,
      body.reason,
      idempotencyKey,
    );
    res.status(result.replayed ? 200 : 201);
    return result.entry;
  }
}
