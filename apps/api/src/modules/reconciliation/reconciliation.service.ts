import {
  ConfirmMatchInput,
  ErrorCodes,
  QuickBookStatementLineInput,
} from '@ledgerflow/shared';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MatchType, StatementLineStatus, StatementStatus } from '@prisma/client';
import { Queue, Worker } from 'bullmq';
import { PrismaService } from '../../common/prisma/prisma.service';
import { LedgerService } from '../ledger/ledger.service';
import {
  MatchableJournalCandidate,
  matchStatementRows,
  parseStatementCsv,
} from './reconciliation.matcher';

const QUEUE_NAME = 'ledgerflow-reconciliation';

@Injectable()
export class ReconciliationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReconciliationService.name);
  private queue?: Queue;
  private worker?: Worker;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledgerService: LedgerService,
    private readonly config: ConfigService,
  ) {}

  private isQueueEnabled(): boolean {
    return (
      this.config.get<string>('ENABLE_QUEUE') === 'true' &&
      Boolean(this.config.get<string>('REDIS_URL'))
    );
  }

  onModuleInit() {
    if (!this.isQueueEnabled()) {
      this.logger.log('BullMQ queue disabled (ENABLE_QUEUE != true); running reconciliation in-process.');
      return;
    }

    const redisUrl = this.config.get<string>('REDIS_URL')!;
    const connection = { url: redisUrl };
    this.queue = new Queue(QUEUE_NAME, { connection });
    this.worker = new Worker<{ statementId: string; csvContent: string }>(
      QUEUE_NAME,
      async (job) => {
        await this.processStatement(job.data.statementId, job.data.csvContent);
      },
      {
        connection,
        concurrency: 2,
        stalledInterval: 60_000,
        drainDelay: 10,
      },
    );

    this.worker.on('failed', (job, err) => {
      this.logger.error(`Reconciliation job ${job?.id} failed: ${err.message}`);
    });
  }

  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue?.close();
  }

  async uploadStatement(
    workspaceId: string,
    actorId: string,
    fileName: string,
    csvContent: string,
  ) {
    if (!csvContent.trim()) {
      throw new BadRequestException({
        code: ErrorCodes.STATEMENT_INVALID_FORMAT,
        message: 'Uploaded CSV file is empty',
      });
    }

    const statement = await this.prisma.bankStatement.create({
      data: {
        workspaceId,
        uploadedById: actorId,
        fileName: fileName.slice(0, 255),
        storageKey: `inline/${Date.now()}-${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`.slice(0, 255),
        status: StatementStatus.PENDING,
      },
    });

    if (this.queue) {
      await this.queue.add('parse-and-match', { statementId: statement.id, csvContent });
    } else {
      await this.processStatement(statement.id, csvContent);
    }

    return this.getStatement(workspaceId, statement.id);
  }

  async generateSampleCsv(workspaceId: string, baseCurrency: string): Promise<string> {
    const entries = await this.prisma.journalEntry.findMany({
      where: { workspaceId, status: 'POSTED', reconciliationMatch: null },
      include: {
        lines: { include: { account: { select: { code: true, type: true } } } },
      },
      orderBy: { entryDate: 'desc' },
      take: 6,
    });

    const header = 'transaction_date,description,reference_code,amount_minor,currency';
    const rows: string[] = [header];

    let idx = 0;
    for (const entry of entries) {
      let bankImpact = 0n;
      for (const line of entry.lines) {
        if (line.account.type === 'ASSET' && line.account.code.startsWith('11')) {
          bankImpact += line.direction === 'DEBIT' ? line.amountMinor : -line.amountMinor;
        }
      }
      if (bankImpact === 0n) continue;

      const d = new Date(entry.entryDate.getTime());
      if (idx === 1) {
        // Shift +1 day to demonstrate FUZZY matching
        d.setUTCDate(d.getUTCDate() + 1);
      }
      const dateStr = d.toISOString().slice(0, 10);
      const safeDesc = entry.description.replaceAll(',', ' ');
      const ref = idx === 1 ? '' : (entry.referenceCode ?? '');
      const row = `${dateStr},${safeDesc},${ref},${bankImpact.toString()},${baseCurrency}`;
      rows.push(row);
      if (idx === 0) {
        // Duplicate first row to demonstrate SHA-256 deduplication
        rows.push(row);
      }
      idx++;
    }

    const today = new Date().toISOString().slice(0, 10);
    rows.push(`${today},Phi SMS banking chua ghi so,SMS-FEE-DEMO,-55000,${baseCurrency}`);
    rows.push('bad-date,Dong loi dinh dang de test validation,ERR-DEMO,abc,' + baseCurrency);
    return `${rows.join('\n')}\n`;
  }

  async processStatement(statementId: string, csvContent: string): Promise<void> {
    const startMs = Date.now();
    const statement = await this.prisma.bankStatement.findUnique({
      where: { id: statementId },
    });
    if (!statement) return;

    await this.prisma.bankStatement.update({
      where: { id: statementId },
      data: { status: StatementStatus.PROCESSING },
    });

    try {
      const parsed = parseStatementCsv(csvContent);

      // Load candidate POSTED entries impacting cash/bank accounts (code starting with 11)
      const entries = await this.prisma.journalEntry.findMany({
        where: {
          workspaceId: statement.workspaceId,
          status: 'POSTED',
          reconciliationMatch: null,
        },
        include: {
          lines: { include: { account: { select: { code: true, type: true } } } },
        },
      });

      const candidates: MatchableJournalCandidate[] = [];
      for (const entry of entries) {
        let bankImpact = 0n;
        let touchesCash = false;
        for (const line of entry.lines) {
          if (line.account.type === 'ASSET' && line.account.code.startsWith('11')) {
            touchesCash = true;
            bankImpact += line.direction === 'DEBIT' ? line.amountMinor : -line.amountMinor;
          }
        }
        if (touchesCash && bankImpact !== 0n) {
          candidates.push({
            id: entry.id,
            entryNumber: entry.entryNumber,
            entryDate: entry.entryDate.toISOString().slice(0, 10),
            description: entry.description,
            referenceCode: entry.referenceCode,
            bankImpactMinor: bankImpact,
          });
        }
      }

      const scoredMatches = matchStatementRows(parsed.rows, candidates);
      const matchByRowIdx = new Map(scoredMatches.map((m) => [m.statementRowIndex, m]));

      let matchedCount = 0;

      await this.prisma.$transaction(async (tx) => {
        for (let i = 0; i < parsed.rows.length; i++) {
          const row = parsed.rows[i];
          const match = matchByRowIdx.get(i);
          const initialStatus: StatementLineStatus = match
            ? match.matchType === 'EXACT'
              ? StatementLineStatus.MATCHED
              : StatementLineStatus.SUGGESTED
            : StatementLineStatus.UNMATCHED;

          const createdLine = await tx.bankStatementLine.create({
            data: {
              statementId: statement.id,
              rowNumber: row.rowNumber,
              transactionDate: new Date(`${row.transactionDate}T00:00:00.000Z`),
              description: row.description,
              referenceCode: row.referenceCode,
              amountMinor: row.amountMinor,
              currency: row.currency,
              dedupeHash: row.dedupeHash,
              status: initialStatus,
            },
          });

          if (match) {
            if (match.matchType === 'EXACT') matchedCount++;
            await tx.reconciliationMatch.create({
              data: {
                statementLineId: createdLine.id,
                entryId: match.entryId,
                matchType: match.matchType === 'EXACT' ? MatchType.EXACT : MatchType.FUZZY,
                confidence: match.confidence,
                confirmedAt: match.matchType === 'EXACT' ? new Date() : null,
              },
            });
          }
        }

        await tx.bankStatement.update({
          where: { id: statement.id },
          data: {
            status: StatementStatus.COMPLETED,
            totalRows: parsed.totalDataRows,
            parsedRows: parsed.rows.length,
            skippedRows: parsed.skippedDuplicates,
            matchedRows: matchedCount,
            errorSummary: parsed.errors.length > 0 ? (parsed.errors as unknown as object) : undefined,
            processingMs: Date.now() - startMs,
          },
        });

        await tx.auditLog.create({
          data: {
            workspaceId: statement.workspaceId,
            actorId: statement.uploadedById,
            action: 'reconciliation.statement_processed',
            entityType: 'bank_statement',
            entityId: statement.id,
            metadata: {
              totalRows: parsed.totalDataRows,
              parsedRows: parsed.rows.length,
              skippedDuplicates: parsed.skippedDuplicates,
              matchedRows: matchedCount,
              errorCount: parsed.errors.length,
            },
          },
        });
      });
    } catch (err) {
      await this.prisma.bankStatement.update({
        where: { id: statementId },
        data: {
          status: StatementStatus.FAILED,
          errorSummary: [{ rowNumber: 0, reason: err instanceof Error ? err.message : 'Parse error' }],
          processingMs: Date.now() - startMs,
        },
      });
    }
  }

  async listStatements(workspaceId: string) {
    const rows = await this.prisma.bankStatement.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((s) => ({
      ...s,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    }));
  }

  async getStatement(workspaceId: string, statementId: string) {
    const statement = await this.prisma.bankStatement.findFirst({
      where: { id: statementId, workspaceId },
      include: {
        lines: {
          orderBy: { rowNumber: 'asc' },
          include: {
            match: {
              include: {
                entry: {
                  select: { id: true, entryNumber: true, entryDate: true, description: true, referenceCode: true },
                },
              },
            },
          },
        },
      },
    });
    if (!statement) {
      throw new NotFoundException({ code: 'STATEMENT_NOT_FOUND', message: 'Statement not found' });
    }

    return {
      ...statement,
      createdAt: statement.createdAt.toISOString(),
      updatedAt: statement.updatedAt.toISOString(),
      lines: statement.lines.map((line) => ({
        id: line.id,
        rowNumber: line.rowNumber,
        transactionDate: line.transactionDate.toISOString().slice(0, 10),
        description: line.description,
        referenceCode: line.referenceCode,
        amountMinor: line.amountMinor.toString(),
        currency: line.currency,
        status: line.status,
        match: line.match
          ? {
              id: line.match.id,
              matchType: line.match.matchType,
              confidence: Number(line.match.confidence),
              confirmedAt: line.match.confirmedAt?.toISOString() ?? null,
              entry: {
                ...line.match.entry,
                entryDate: line.match.entry.entryDate.toISOString().slice(0, 10),
              },
            }
          : null,
      })),
    };
  }

  async confirmMatch(
    workspaceId: string,
    lineId: string,
    actorId: string,
    input: ConfirmMatchInput,
  ) {
    const line = await this.prisma.bankStatementLine.findFirst({
      where: { id: lineId, statement: { workspaceId } },
      include: { match: true },
    });
    if (!line) {
      throw new NotFoundException({ code: 'LINE_NOT_FOUND', message: 'Statement line not found' });
    }

    const entry = await this.prisma.journalEntry.findFirst({
      where: { id: input.entryId, workspaceId, status: 'POSTED' },
    });
    if (!entry) {
      throw new NotFoundException({ code: 'ENTRY_NOT_FOUND', message: 'Posted entry not found' });
    }

    await this.prisma.$transaction(async (tx) => {
      if (line.match && line.match.entryId === input.entryId) {
        await tx.reconciliationMatch.update({
          where: { id: line.match.id },
          data: { confirmedById: actorId, confirmedAt: new Date(), notes: input.notes },
        });
      } else {
        if (line.match) {
          await tx.reconciliationMatch.delete({ where: { id: line.match.id } });
        }
        await tx.reconciliationMatch.create({
          data: {
            statementLineId: line.id,
            entryId: input.entryId,
            matchType: MatchType.MANUAL,
            confidence: 100,
            confirmedById: actorId,
            confirmedAt: new Date(),
            notes: input.notes,
          },
        });
      }

      if (line.status !== StatementLineStatus.MATCHED) {
        await tx.bankStatementLine.update({
          where: { id: line.id },
          data: { status: StatementLineStatus.MATCHED },
        });
        await tx.bankStatement.update({
          where: { id: line.statementId },
          data: { matchedRows: { increment: 1 } },
        });
      }
    });

    return { success: true };
  }

  async ignoreLine(workspaceId: string, lineId: string) {
    const line = await this.prisma.bankStatementLine.findFirst({
      where: { id: lineId, statement: { workspaceId } },
      include: { match: true },
    });
    if (!line) {
      throw new NotFoundException({ code: 'LINE_NOT_FOUND', message: 'Statement line not found' });
    }

    await this.prisma.$transaction(async (tx) => {
      if (line.match) {
        await tx.reconciliationMatch.delete({ where: { id: line.match.id } });
      }
      await tx.bankStatementLine.update({
        where: { id: line.id },
        data: { status: StatementLineStatus.IGNORED },
      });
    });

    return { success: true };
  }

  async quickBookLine(
    workspaceId: string,
    baseCurrency: string,
    lineId: string,
    actorId: string,
    input: QuickBookStatementLineInput,
  ) {
    const line = await this.prisma.bankStatementLine.findFirst({
      where: { id: lineId, statement: { workspaceId } },
      include: { match: true },
    });
    if (!line) {
      throw new NotFoundException({ code: 'LINE_NOT_FOUND', message: 'Statement line not found' });
    }
    if (line.status === StatementLineStatus.MATCHED) {
      throw new ConflictException({
        code: ErrorCodes.RECONCILIATION_ALREADY_MATCHED,
        message: 'Statement line is already matched',
      });
    }

    const absAmount = (line.amountMinor < 0n ? -line.amountMinor : line.amountMinor).toString();
    const isInflow = line.amountMinor > 0n;

    const { entry } = await this.ledgerService.createEntry(
      workspaceId,
      baseCurrency,
      actorId,
      {
        entryDate: line.transactionDate.toISOString().slice(0, 10),
        description: input.description ?? line.description,
        referenceCode: line.referenceCode ?? undefined,
        postImmediately: true,
        lines: isInflow
          ? [
              { accountId: input.bankAccountId, direction: 'DEBIT', amountMinor: absAmount },
              { accountId: input.offsetAccountId, direction: 'CREDIT', amountMinor: absAmount },
            ]
          : [
              { accountId: input.offsetAccountId, direction: 'DEBIT', amountMinor: absAmount },
              { accountId: input.bankAccountId, direction: 'CREDIT', amountMinor: absAmount },
            ],
      },
      `quickbook-${line.id}`,
    );

    await this.confirmMatch(workspaceId, line.id, actorId, {
      entryId: entry.id,
      notes: 'Quick-booked from reconciliation workbench',
    });

    return { entry, matched: true };
  }
}
