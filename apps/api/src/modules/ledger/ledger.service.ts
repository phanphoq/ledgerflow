import { CreateJournalEntryInput, ErrorCodes } from '@ledgerflow/shared';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AccountType, EntryDirection, IdempotencyStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  computeCanonicalRequestHash,
  computeNormalDelta,
  generateEntryNumber,
  parseUtcDateOnly,
} from './ledger.utils';

export interface JournalLineDto {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  direction: EntryDirection;
  amountMinor: string;
  currency: string;
  memo: string | null;
}

export interface JournalEntryDto {
  id: string;
  workspaceId: string;
  entryNumber: string;
  entryDate: string;
  description: string;
  referenceCode: string | null;
  currency: string;
  status: string;
  reversalOfId: string | null;
  postedAt: string | null;
  createdAt: string;
  lines: JournalLineDto[];
}

interface LockedAccountRow {
  id: string;
  type: AccountType;
  currency: string;
  workspace_id: string;
  is_active: boolean;
}

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

const ENTRY_INCLUDE = {
  lines: {
    include: { account: { select: { code: true, name: true } } },
    orderBy: [{ direction: 'asc' as const }, { createdAt: 'asc' as const }],
  },
};

function toEntryDto(entry: {
  id: string;
  workspaceId: string;
  entryNumber: string;
  entryDate: Date;
  description: string;
  referenceCode: string | null;
  currency: string;
  status: string;
  reversalOfId: string | null;
  postedAt: Date | null;
  createdAt: Date;
  lines: Array<{
    id: string;
    accountId: string;
    direction: EntryDirection;
    amountMinor: bigint;
    currency: string;
    memo: string | null;
    account: { code: string; name: string };
  }>;
}): JournalEntryDto {
  return {
    id: entry.id,
    workspaceId: entry.workspaceId,
    entryNumber: entry.entryNumber,
    entryDate: entry.entryDate.toISOString().slice(0, 10),
    description: entry.description,
    referenceCode: entry.referenceCode,
    currency: entry.currency,
    status: entry.status,
    reversalOfId: entry.reversalOfId,
    postedAt: entry.postedAt?.toISOString() ?? null,
    createdAt: entry.createdAt.toISOString(),
    lines: entry.lines.map((line) => ({
      id: line.id,
      accountId: line.accountId,
      accountCode: line.account.code,
      accountName: line.account.name,
      direction: line.direction,
      amountMinor: line.amountMinor.toString(),
      currency: line.currency,
      memo: line.memo,
    })),
  };
}

@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  private validateIdempotencyKey(key?: string): string {
    const trimmed = key?.trim() ?? '';
    if (trimmed.length < 8 || trimmed.length > 128) {
      throw new BadRequestException({
        code: 'INVALID_IDEMPOTENCY_KEY',
        message: 'Idempotency-Key header is required (8–128 characters)',
      });
    }
    return trimmed;
  }

  private async waitForCompletedIdempotency(
    workspaceId: string,
    key: string,
    requestHash: string,
  ): Promise<JournalEntryDto> {
    for (let attempt = 0; attempt < 40; attempt++) {
      const record = await this.prisma.idempotencyKey.findUnique({
        where: { workspaceId_key: { workspaceId, key } },
      });

      if (record && record.requestHash !== requestHash) {
        throw new ConflictException({
          code: ErrorCodes.IDEMPOTENCY_KEY_CONFLICT,
          message: 'Idempotency-Key was already used with a different request payload',
        });
      }

      if (record?.status === IdempotencyStatus.COMPLETED && record.responseBody) {
        return record.responseBody as unknown as JournalEntryDto;
      }

      if (record?.status === IdempotencyStatus.FAILED) {
        throw new ConflictException({
          code: ErrorCodes.IDEMPOTENCY_IN_PROGRESS,
          message: 'Previous request with this Idempotency-Key failed; retry with a new key',
        });
      }

      await new Promise((resolve) => setTimeout(resolve, 40));
    }

    throw new ConflictException({
      code: ErrorCodes.IDEMPOTENCY_IN_PROGRESS,
      message: 'Another request with this Idempotency-Key is still processing',
    });
  }

  async createEntry(
    workspaceId: string,
    baseCurrency: string,
    actorId: string,
    input: CreateJournalEntryInput,
    rawIdempotencyKey?: string,
  ): Promise<{ entry: JournalEntryDto; replayed: boolean }> {
    const key = this.validateIdempotencyKey(rawIdempotencyKey);
    const requestHash = computeCanonicalRequestHash(input);

    // Fast path replay check
    const existing = await this.prisma.idempotencyKey.findUnique({
      where: { workspaceId_key: { workspaceId, key } },
    });
    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new ConflictException({
          code: ErrorCodes.IDEMPOTENCY_KEY_CONFLICT,
          message: 'Idempotency-Key was already used with a different request payload',
        });
      }
      if (existing.status === IdempotencyStatus.COMPLETED && existing.responseBody) {
        return { entry: existing.responseBody as unknown as JournalEntryDto, replayed: true };
      }
      return {
        entry: await this.waitForCompletedIdempotency(workspaceId, key, requestHash),
        replayed: true,
      };
    }

    const entryDate = parseUtcDateOnly(input.entryDate);
    const sortedAccountIds = [...new Set(input.lines.map((l) => l.accountId))].sort();

    try {
      const entryDto = await this.prisma.$transaction(async (tx) => {
        // Reserve idempotency key atomically inside the same transaction
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        const idemRecord = await tx.idempotencyKey.create({
          data: {
            workspaceId,
            key,
            requestHash,
            status: IdempotencyStatus.PROCESSING,
            expiresAt,
          },
        });

        // Deterministic sorted row locking prevents AB/BA deadlocks under concurrent transfers
        const lockedAccounts = await tx.$queryRaw<LockedAccountRow[]>`
          SELECT id, type, currency, workspace_id, is_active
          FROM accounts
          WHERE id = ANY(${sortedAccountIds}::uuid[])
          ORDER BY id ASC
          FOR UPDATE
        `;

        if (lockedAccounts.length !== sortedAccountIds.length) {
          throw new BadRequestException({
            code: 'ACCOUNT_NOT_FOUND',
            message: 'One or more referenced accounts do not exist',
          });
        }

        const accountMap = new Map<string, LockedAccountRow>();
        for (const acc of lockedAccounts) {
          if (acc.workspace_id !== workspaceId) {
            throw new BadRequestException({
              code: ErrorCodes.WORKSPACE_ACCESS_DENIED,
              message: 'Referenced account belongs to a different workspace',
            });
          }
          if (acc.currency.trim() !== baseCurrency.trim()) {
            throw new BadRequestException({
              code: ErrorCodes.LEDGER_CURRENCY_MISMATCH,
              message: `Account currency must match workspace currency (${baseCurrency})`,
            });
          }
          if (!acc.is_active) {
            throw new BadRequestException({
              code: 'ACCOUNT_INACTIVE',
              message: 'Cannot post to an inactive account',
            });
          }
          accountMap.set(acc.id, acc);
        }

        // Lifecycle: DRAFT -> insert lines -> POSTED (satisfies DB immutability & balance triggers)
        const entry = await tx.journalEntry.create({
          data: {
            workspaceId,
            entryNumber: generateEntryNumber(input.entryDate),
            entryDate,
            description: input.description,
            referenceCode: input.referenceCode,
            currency: baseCurrency,
            status: 'DRAFT',
            createdById: actorId,
          },
        });

        for (const line of input.lines) {
          const amountMinor = BigInt(line.amountMinor);
          const account = accountMap.get(line.accountId)!;

          await tx.journalLine.create({
            data: {
              entryId: entry.id,
              accountId: line.accountId,
              direction: line.direction,
              amountMinor,
              currency: baseCurrency,
              memo: line.memo,
            },
          });

          if (input.postImmediately) {
            const delta = computeNormalDelta(account.type, line.direction, amountMinor);
            await tx.account.update({
              where: { id: account.id },
              data: { cachedBalanceMinor: { increment: delta } },
            });

            await tx.dailyAccountBalance.upsert({
              where: {
                workspaceId_accountId_balanceDate: {
                  workspaceId,
                  accountId: account.id,
                  balanceDate: entryDate,
                },
              },
              create: {
                workspaceId,
                accountId: account.id,
                balanceDate: entryDate,
                debitTotalMinor: line.direction === EntryDirection.DEBIT ? amountMinor : 0n,
                creditTotalMinor: line.direction === EntryDirection.CREDIT ? amountMinor : 0n,
                netChangeMinor: delta,
              },
              update: {
                debitTotalMinor: {
                  increment: line.direction === EntryDirection.DEBIT ? amountMinor : 0n,
                },
                creditTotalMinor: {
                  increment: line.direction === EntryDirection.CREDIT ? amountMinor : 0n,
                },
                netChangeMinor: { increment: delta },
              },
            });
          }
        }

        if (input.postImmediately) {
          await tx.journalEntry.update({
            where: { id: entry.id },
            data: { status: 'POSTED', postedAt: new Date() },
          });
        }

        await tx.auditLog.create({
          data: {
            workspaceId,
            actorId,
            action: input.postImmediately ? 'journal_entry.posted' : 'journal_entry.draft_created',
            entityType: 'journal_entry',
            entityId: entry.id,
            metadata: {
              entryNumber: entry.entryNumber,
              referenceCode: input.referenceCode ?? null,
              lineCount: input.lines.length,
            },
          },
        });

        const fullEntry = await tx.journalEntry.findUniqueOrThrow({
          where: { id: entry.id },
          include: ENTRY_INCLUDE,
        });
        const dto = toEntryDto(fullEntry);

        await tx.idempotencyKey.update({
          where: { id: idemRecord.id },
          data: {
            status: IdempotencyStatus.COMPLETED,
            responseStatus: 201,
            responseBody: dto as unknown as Prisma.InputJsonValue,
          },
        });

        return dto;
      });

      return { entry: entryDto, replayed: false };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        // Concurrent request inserted the exact same Idempotency-Key first; replay once it commits
        const replayed = await this.waitForCompletedIdempotency(workspaceId, key, requestHash);
        return { entry: replayed, replayed: true };
      }
      throw err;
    }
  }

  async reverseEntry(
    workspaceId: string,
    entryId: string,
    actorId: string,
    reason: string,
    rawIdempotencyKey?: string,
  ): Promise<{ entry: JournalEntryDto; replayed: boolean }> {
    const key = this.validateIdempotencyKey(rawIdempotencyKey);
    const requestHash = computeCanonicalRequestHash({ entryId, reason });

    const existingIdem = await this.prisma.idempotencyKey.findUnique({
      where: { workspaceId_key: { workspaceId, key } },
    });
    if (existingIdem) {
      if (existingIdem.requestHash !== requestHash) {
        throw new ConflictException({
          code: ErrorCodes.IDEMPOTENCY_KEY_CONFLICT,
          message: 'Idempotency-Key was already used with a different request payload',
        });
      }
      if (existingIdem.status === IdempotencyStatus.COMPLETED && existingIdem.responseBody) {
        return { entry: existingIdem.responseBody as unknown as JournalEntryDto, replayed: true };
      }
      return {
        entry: await this.waitForCompletedIdempotency(workspaceId, key, requestHash),
        replayed: true,
      };
    }

    try {
      const dto = await this.prisma.$transaction(async (tx) => {
        const idemRecord = await tx.idempotencyKey.create({
          data: {
            workspaceId,
            key,
            requestHash,
            status: IdempotencyStatus.PROCESSING,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });

        const original = await tx.journalEntry.findFirst({
          where: { id: entryId, workspaceId },
          include: { lines: true },
        });
        if (!original) {
          throw new NotFoundException({
            code: 'ENTRY_NOT_FOUND',
            message: 'Journal entry not found in workspace',
          });
        }
        if (original.status === 'REVERSED') {
          throw new ConflictException({
            code: ErrorCodes.LEDGER_ALREADY_REVERSED,
            message: 'Journal entry has already been reversed',
          });
        }
        if (original.status !== 'POSTED') {
          throw new BadRequestException({
            code: 'ENTRY_NOT_POSTED',
            message: 'Only POSTED journal entries can be reversed',
          });
        }

        const sortedAccountIds = [...new Set(original.lines.map((l) => l.accountId))].sort();
        const lockedAccounts = await tx.$queryRaw<LockedAccountRow[]>`
          SELECT id, type, currency, workspace_id, is_active
          FROM accounts
          WHERE id = ANY(${sortedAccountIds}::uuid[])
          ORDER BY id ASC
          FOR UPDATE
        `;
        const accountMap = new Map(lockedAccounts.map((a) => [a.id, a]));

        const reversalDate = new Date(
          Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()),
        );
        const reversalDateStr = reversalDate.toISOString().slice(0, 10);

        const reversal = await tx.journalEntry.create({
          data: {
            workspaceId,
            entryNumber: generateEntryNumber(reversalDateStr, 'REV'),
            entryDate: reversalDate,
            description: `Reversal of ${original.entryNumber}: ${reason}`.slice(0, 255),
            referenceCode: original.referenceCode,
            currency: original.currency,
            status: 'DRAFT',
            reversalOfId: original.id,
            createdById: actorId,
          },
        });

        for (const origLine of original.lines) {
          const invertedDirection: EntryDirection =
            origLine.direction === EntryDirection.DEBIT
              ? EntryDirection.CREDIT
              : EntryDirection.DEBIT;
          const account = accountMap.get(origLine.accountId)!;

          await tx.journalLine.create({
            data: {
              entryId: reversal.id,
              accountId: origLine.accountId,
              direction: invertedDirection,
              amountMinor: origLine.amountMinor,
              currency: original.currency,
              memo: `Reversal: ${origLine.memo ?? ''}`.trim().slice(0, 255),
            },
          });

          const delta = computeNormalDelta(account.type, invertedDirection, origLine.amountMinor);
          await tx.account.update({
            where: { id: account.id },
            data: { cachedBalanceMinor: { increment: delta } },
          });

          await tx.dailyAccountBalance.upsert({
            where: {
              workspaceId_accountId_balanceDate: {
                workspaceId,
                accountId: account.id,
                balanceDate: reversalDate,
              },
            },
            create: {
              workspaceId,
              accountId: account.id,
              balanceDate: reversalDate,
              debitTotalMinor: invertedDirection === EntryDirection.DEBIT ? origLine.amountMinor : 0n,
              creditTotalMinor:
                invertedDirection === EntryDirection.CREDIT ? origLine.amountMinor : 0n,
              netChangeMinor: delta,
            },
            update: {
              debitTotalMinor: {
                increment: invertedDirection === EntryDirection.DEBIT ? origLine.amountMinor : 0n,
              },
              creditTotalMinor: {
                increment: invertedDirection === EntryDirection.CREDIT ? origLine.amountMinor : 0n,
              },
              netChangeMinor: { increment: delta },
            },
          });
        }

        await tx.journalEntry.update({
          where: { id: reversal.id },
          data: { status: 'POSTED', postedAt: new Date() },
        });

        // Allowed single-column immutable transition: POSTED -> REVERSED
        await tx.journalEntry.update({
          where: { id: original.id },
          data: { status: 'REVERSED' },
        });

        await tx.auditLog.create({
          data: {
            workspaceId,
            actorId,
            action: 'journal_entry.reversed',
            entityType: 'journal_entry',
            entityId: original.id,
            metadata: { reversalEntryId: reversal.id, reason },
          },
        });

        const full = await tx.journalEntry.findUniqueOrThrow({
          where: { id: reversal.id },
          include: ENTRY_INCLUDE,
        });
        const resultDto = toEntryDto(full);

        await tx.idempotencyKey.update({
          where: { id: idemRecord.id },
          data: {
            status: IdempotencyStatus.COMPLETED,
            responseStatus: 201,
            responseBody: resultDto as unknown as Prisma.InputJsonValue,
          },
        });

        return resultDto;
      });

      return { entry: dto, replayed: false };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        const replayed = await this.waitForCompletedIdempotency(workspaceId, key, requestHash);
        return { entry: replayed, replayed: true };
      }
      throw err;
    }
  }

  async listEntries(
    workspaceId: string,
    params: { status?: string; search?: string; page?: number; pageSize?: number },
  ) {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 25));
    const where: Prisma.JournalEntryWhereInput = {
      workspaceId,
      ...(params.status ? { status: params.status as 'DRAFT' | 'POSTED' | 'REVERSED' } : {}),
      ...(params.search
        ? {
            OR: [
              { description: { contains: params.search, mode: 'insensitive' } },
              { entryNumber: { contains: params.search, mode: 'insensitive' } },
              { referenceCode: { contains: params.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.journalEntry.count({ where }),
      this.prisma.journalEntry.findMany({
        where,
        include: ENTRY_INCLUDE,
        orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: rows.map(toEntryDto),
      total,
      page,
      pageSize,
    };
  }

  async postDraft(
    workspaceId: string,
    entryId: string,
    actorId: string,
  ): Promise<JournalEntryDto> {
    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.journalEntry.findFirst({
        where: { id: entryId, workspaceId },
        include: { lines: true },
      });
      if (!entry) {
        throw new NotFoundException({
          code: 'ENTRY_NOT_FOUND',
          message: 'Journal entry not found in workspace',
        });
      }
      if (entry.status !== 'DRAFT') {
        throw new BadRequestException({
          code: ErrorCodes.LEDGER_ENTRY_IMMUTABLE,
          message: `Only DRAFT entries can be posted (current status: ${entry.status})`,
        });
      }
      if (entry.lines.length < 2) {
        throw new BadRequestException({
          code: ErrorCodes.LEDGER_UNBALANCED_ENTRY,
          message: 'Journal entry requires at least 2 lines before posting',
        });
      }

      const net = entry.lines.reduce(
        (acc, l) => (l.direction === EntryDirection.DEBIT ? acc + l.amountMinor : acc - l.amountMinor),
        0n,
      );
      if (net !== 0n) {
        throw new BadRequestException({
          code: ErrorCodes.LEDGER_UNBALANCED_ENTRY,
          message: 'Journal entry is unbalanced: SUM(DEBIT) must equal SUM(CREDIT)',
        });
      }

      const sortedAccountIds = [...new Set(entry.lines.map((l) => l.accountId))].sort();
      const lockedAccounts = await tx.$queryRaw<LockedAccountRow[]>`
        SELECT id, type, currency, workspace_id, is_active
        FROM accounts
        WHERE id = ANY(${sortedAccountIds}::uuid[])
        ORDER BY id ASC
        FOR UPDATE
      `;
      const accountMap = new Map(lockedAccounts.map((a) => [a.id, a]));

      for (const line of entry.lines) {
        const account = accountMap.get(line.accountId);
        if (!account || account.workspace_id !== workspaceId || !account.is_active) {
          throw new BadRequestException({
            code: 'ACCOUNT_INVALID',
            message: 'Draft references an invalid or inactive account',
          });
        }
        const delta = computeNormalDelta(account.type, line.direction, line.amountMinor);
        await tx.account.update({
          where: { id: account.id },
          data: { cachedBalanceMinor: { increment: delta } },
        });
        await tx.dailyAccountBalance.upsert({
          where: {
            workspaceId_accountId_balanceDate: {
              workspaceId,
              accountId: account.id,
              balanceDate: entry.entryDate,
            },
          },
          create: {
            workspaceId,
            accountId: account.id,
            balanceDate: entry.entryDate,
            debitTotalMinor: line.direction === EntryDirection.DEBIT ? line.amountMinor : 0n,
            creditTotalMinor: line.direction === EntryDirection.CREDIT ? line.amountMinor : 0n,
            netChangeMinor: delta,
          },
          update: {
            debitTotalMinor: {
              increment: line.direction === EntryDirection.DEBIT ? line.amountMinor : 0n,
            },
            creditTotalMinor: {
              increment: line.direction === EntryDirection.CREDIT ? line.amountMinor : 0n,
            },
            netChangeMinor: { increment: delta },
          },
        });
      }

      await tx.journalEntry.update({
        where: { id: entry.id },
        data: { status: 'POSTED', postedAt: new Date() },
      });

      await tx.auditLog.create({
        data: {
          workspaceId,
          actorId,
          action: 'journal_entry.posted',
          entityType: 'journal_entry',
          entityId: entry.id,
          metadata: { entryNumber: entry.entryNumber, fromDraft: true },
        },
      });

      const full = await tx.journalEntry.findUniqueOrThrow({
        where: { id: entry.id },
        include: ENTRY_INCLUDE,
      });
      return toEntryDto(full);
    });
  }

  async deleteDraft(
    workspaceId: string,
    entryId: string,
    actorId: string,
  ): Promise<{ deleted: true; id: string }> {
    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.journalEntry.findFirst({
        where: { id: entryId, workspaceId },
      });
      if (!entry) {
        throw new NotFoundException({
          code: 'ENTRY_NOT_FOUND',
          message: 'Journal entry not found in workspace',
        });
      }
      if (entry.status !== 'DRAFT') {
        throw new BadRequestException({
          code: ErrorCodes.LEDGER_ENTRY_IMMUTABLE,
          message: 'Only DRAFT entries can be deleted; use reversal for POSTED entries',
        });
      }

      await tx.journalEntry.delete({ where: { id: entry.id } });
      await tx.auditLog.create({
        data: {
          workspaceId,
          actorId,
          action: 'journal_entry.draft_deleted',
          entityType: 'journal_entry',
          entityId: entry.id,
          metadata: { entryNumber: entry.entryNumber },
        },
      });

      return { deleted: true, id: entry.id };
    });
  }

  async getEntry(workspaceId: string, entryId: string): Promise<JournalEntryDto> {
    const entry = await this.prisma.journalEntry.findFirst({
      where: { id: entryId, workspaceId },
      include: ENTRY_INCLUDE,
    });
    if (!entry) {
      throw new NotFoundException({
        code: 'ENTRY_NOT_FOUND',
        message: 'Journal entry not found in workspace',
      });
    }
    return toEntryDto(entry);
  }
}
