import { randomUUID } from 'node:crypto';
import { ForbiddenException, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccountType, PrismaClient, WorkspaceRole } from '@prisma/client';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { WorkspaceRoleGuard } from '../src/modules/auth/guards/workspace-role.guard';
import { LedgerService } from '../src/modules/ledger/ledger.service';

describe('LedgerFlow PostgreSQL 16 Invariants & Concurrency (Integration)', () => {
  const prisma = new PrismaService();
  const ledgerService = new LedgerService(prisma);

  let userAId: string;
  let userBId: string;
  let wsAId: string;
  let wsBId: string;
  let cashAccId: string;
  let revAccId: string;
  let expAccId: string;

  beforeAll(async () => {
    await prisma.$connect();

    const suffix = randomUUID().slice(0, 8);
    const userA = await prisma.user.create({
      data: {
        email: `int-a-${suffix}@ledgerflow.test`,
        fullName: 'Integration User A',
        passwordHash: 'test-hash-not-used-for-login',
      },
    });
    const userB = await prisma.user.create({
      data: {
        email: `int-b-${suffix}@ledgerflow.test`,
        fullName: 'Integration User B',
        passwordHash: 'test-hash-not-used-for-login',
      },
    });
    userAId = userA.id;
    userBId = userB.id;

    const wsA = await prisma.workspace.create({
      data: {
        name: 'Int Test WS A',
        slug: `int-ws-a-${suffix}`,
        baseCurrency: 'VND',
        members: { create: { userId: userAId, role: WorkspaceRole.OWNER } },
      },
    });
    const wsB = await prisma.workspace.create({
      data: {
        name: 'Int Test WS B',
        slug: `int-ws-b-${suffix}`,
        baseCurrency: 'VND',
        members: { create: { userId: userBId, role: WorkspaceRole.OWNER } },
      },
    });
    wsAId = wsA.id;
    wsBId = wsB.id;

    const cash = await prisma.account.create({
      data: { workspaceId: wsAId, code: '1120', name: 'Bank', type: AccountType.ASSET, currency: 'VND' },
    });
    const rev = await prisma.account.create({
      data: { workspaceId: wsAId, code: '4110', name: 'Revenue', type: AccountType.REVENUE, currency: 'VND' },
    });
    const exp = await prisma.account.create({
      data: { workspaceId: wsAId, code: '5110', name: 'Expense', type: AccountType.EXPENSE, currency: 'VND' },
    });
    cashAccId = cash.id;
    revAccId = rev.id;
    expAccId = exp.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('rejects unbalanced journal entries at PostgreSQL deferred trigger level', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        const entry = await tx.journalEntry.create({
          data: {
            workspaceId: wsAId,
            entryNumber: `BAD-${randomUUID().slice(0, 6)}`,
            entryDate: new Date('2026-12-01T00:00:00.000Z'),
            description: 'Should fail balance trigger',
            currency: 'VND',
            status: 'DRAFT',
            createdById: userAId,
          },
        });
        await tx.journalLine.createMany({
          data: [
            { entryId: entry.id, accountId: cashAccId, direction: 'DEBIT', amountMinor: 1000n, currency: 'VND' },
            { entryId: entry.id, accountId: revAccId, direction: 'CREDIT', amountMinor: 999n, currency: 'VND' },
          ],
        });
        await tx.journalEntry.update({ where: { id: entry.id }, data: { status: 'POSTED' } });
      }),
    ).rejects.toThrow(/unbalanced/i);
  });

  it('blocks UPDATE and DELETE on POSTED entries and lines via immutability trigger', async () => {
    const { entry } = await ledgerService.createEntry(
      wsAId,
      'VND',
      userAId,
      {
        entryDate: '2026-12-02',
        description: 'Immutable posted entry',
        postImmediately: true,
        lines: [
          { accountId: cashAccId, direction: 'DEBIT', amountMinor: '50000' },
          { accountId: revAccId, direction: 'CREDIT', amountMinor: '50000' },
        ],
      },
      `idem-imm-${randomUUID()}`,
    );

    await expect(
      prisma.journalEntry.update({ where: { id: entry.id }, data: { description: 'Tampered' } }),
    ).rejects.toThrow(/immutable/i);

    await expect(
      prisma.journalEntry.delete({ where: { id: entry.id } }),
    ).rejects.toThrow(/Cannot delete POSTED/i);

    await expect(
      prisma.journalLine.deleteMany({ where: { entryId: entry.id } }),
    ).rejects.toThrow(/Cannot DELETE lines/i);
  });

  it('deduplicates 10 parallel requests sharing one Idempotency-Key into exactly 1 entry', async () => {
    const sharedKey = `idem-race-${randomUUID()}`;
    const payload = {
      entryDate: '2026-12-03',
      description: 'Concurrent duplicate race test',
      referenceCode: 'RACE-001',
      postImmediately: true,
      lines: [
        { accountId: cashAccId, direction: 'DEBIT' as const, amountMinor: '25000' },
        { accountId: revAccId, direction: 'CREDIT' as const, amountMinor: '25000' },
      ],
    };

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        ledgerService.createEntry(wsAId, 'VND', userAId, payload, sharedKey),
      ),
    );

    const uniqueIds = new Set(results.map((r) => r.entry.id));
    expect(uniqueIds.size).toBe(1);

    const persistedCount = await prisma.journalEntry.count({
      where: { workspaceId: wsAId, referenceCode: 'RACE-001' },
    });
    expect(persistedCount).toBe(1);
  });

  it('handles concurrent opposite-direction transfers without deadlocks and reverses cleanly', async () => {
    const cashBefore = (await prisma.account.findUniqueOrThrow({ where: { id: cashAccId } })).cachedBalanceMinor;

    await Promise.all([
      ledgerService.createEntry(
        wsAId,
        'VND',
        userAId,
        {
          entryDate: '2026-12-04',
          description: 'Cash to Expense A->B',
          postImmediately: true,
          lines: [
            { accountId: expAccId, direction: 'DEBIT', amountMinor: '10000' },
            { accountId: cashAccId, direction: 'CREDIT', amountMinor: '10000' },
          ],
        },
        `idem-ab-${randomUUID()}`,
      ),
      ledgerService.createEntry(
        wsAId,
        'VND',
        userAId,
        {
          entryDate: '2026-12-04',
          description: 'Expense to Cash B->A',
          postImmediately: true,
          lines: [
            { accountId: cashAccId, direction: 'DEBIT', amountMinor: '10000' },
            { accountId: expAccId, direction: 'CREDIT', amountMinor: '10000' },
          ],
        },
        `idem-ba-${randomUUID()}`,
      ),
    ]);

    const cashAfterPair = (await prisma.account.findUniqueOrThrow({ where: { id: cashAccId } })).cachedBalanceMinor;
    expect(cashAfterPair).toBe(cashBefore);

    // Create and reverse an entry
    const { entry } = await ledgerService.createEntry(
      wsAId,
      'VND',
      userAId,
      {
        entryDate: '2026-12-05',
        description: 'To be reversed',
        postImmediately: true,
        lines: [
          { accountId: cashAccId, direction: 'DEBIT', amountMinor: '7777' },
          { accountId: revAccId, direction: 'CREDIT', amountMinor: '7777' },
        ],
      },
      `idem-rev-src-${randomUUID()}`,
    );

    await ledgerService.reverseEntry(wsAId, entry.id, userAId, 'Test reversal', `idem-rev-${randomUUID()}`);
    const cashAfterReversal = (await prisma.account.findUniqueOrThrow({ where: { id: cashAccId } })).cachedBalanceMinor;
    expect(cashAfterReversal).toBe(cashBefore);

    // Double reversal must be rejected
    await expect(
      ledgerService.reverseEntry(wsAId, entry.id, userAId, 'Double reverse', `idem-rev2-${randomUUID()}`),
    ).rejects.toThrow(/already been reversed/i);
  });

  it('prevents cross-tenant access via WorkspaceRoleGuard', async () => {
    const guard = new WorkspaceRoleGuard(prisma, new Reflector());
    const ctx = {
      switchToHttp: () => ({
        getRequest: () => ({
          params: { workspaceId: wsBId },
          user: { sub: userAId, email: 'a@test', fullName: 'A', isDemo: false },
        }),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

// Keep PrismaClient referenced cleanly for type verification
export type _Check = PrismaClient;
