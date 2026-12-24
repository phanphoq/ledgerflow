import { CreateBudgetInput } from '@ledgerflow/shared';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class BudgetsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(workspaceId: string) {
    const budgets = await this.prisma.budget.findMany({
      where: { workspaceId },
      include: { account: { select: { code: true, name: true, type: true } } },
      orderBy: [{ periodStart: 'desc' }, { account: { code: 'asc' } }],
    });

    const results = [];
    for (const b of budgets) {
      const start = b.periodStart;
      const end = new Date(
        Date.UTC(
          start.getUTCFullYear(),
          start.getUTCMonth() + (b.period === 'QUARTERLY' ? 3 : 1),
          1,
        ),
      );

      const sums = await this.prisma.journalLine.groupBy({
        by: ['direction'],
        where: {
          accountId: b.accountId,
          entry: {
            workspaceId,
            status: 'POSTED',
            entryDate: { gte: start, lt: end },
          },
        },
        _sum: { amountMinor: true },
      });

      let debit = 0n;
      let credit = 0n;
      for (const s of sums) {
        if (s.direction === 'DEBIT') debit += s._sum.amountMinor ?? 0n;
        else credit += s._sum.amountMinor ?? 0n;
      }
      const spentMinor = debit - credit;
      const utilizationPct =
        b.limitAmountMinor > 0n
          ? Number((spentMinor * 10000n) / b.limitAmountMinor) / 100
          : 0;

      results.push({
        id: b.id,
        accountId: b.accountId,
        accountCode: b.account.code,
        accountName: b.account.name,
        period: b.period,
        periodStart: b.periodStart.toISOString().slice(0, 10),
        limitAmountMinor: b.limitAmountMinor.toString(),
        spentAmountMinor: spentMinor.toString(),
        alertThresholdPct: b.alertThresholdPct,
        utilizationPct,
        isOverThreshold: utilizationPct >= b.alertThresholdPct,
      });
    }

    return results;
  }

  async create(workspaceId: string, actorId: string, input: CreateBudgetInput) {
    const account = await this.prisma.account.findFirst({
      where: { id: input.accountId, workspaceId },
    });
    if (!account) {
      throw new NotFoundException({ code: 'ACCOUNT_NOT_FOUND', message: 'Account not found' });
    }

    const periodStart = new Date(`${input.periodStart}T00:00:00.000Z`);
    const budget = await this.prisma.budget.upsert({
      where: {
        workspaceId_accountId_period_periodStart: {
          workspaceId,
          accountId: input.accountId,
          period: input.period,
          periodStart,
        },
      },
      create: {
        workspaceId,
        accountId: input.accountId,
        period: input.period,
        periodStart,
        limitAmountMinor: BigInt(input.limitAmountMinor),
        alertThresholdPct: input.alertThresholdPct,
      },
      update: {
        limitAmountMinor: BigInt(input.limitAmountMinor),
        alertThresholdPct: input.alertThresholdPct,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        workspaceId,
        actorId,
        action: 'budget.upserted',
        entityType: 'budget',
        entityId: budget.id,
        metadata: { accountCode: account.code, period: input.period },
      },
    });

    return {
      ...budget,
      periodStart: budget.periodStart.toISOString().slice(0, 10),
      limitAmountMinor: budget.limitAmountMinor.toString(),
    };
  }
}
