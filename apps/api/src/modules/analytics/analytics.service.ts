import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(workspaceId: string) {
    const [accounts, lines, unmatchedCount] = await Promise.all([
      this.prisma.account.findMany({ where: { workspaceId } }),
      this.prisma.journalLine.findMany({
        where: { entry: { workspaceId, status: 'POSTED' } },
        include: {
          account: { select: { code: true, name: true, type: true } },
          entry: { select: { entryDate: true } },
        },
      }),
      this.prisma.bankStatementLine.count({
        where: {
          statement: { workspaceId },
          status: { in: ['UNMATCHED', 'SUGGESTED'] },
        },
      }),
    ]);

    let cashBalanceMinor = 0n;
    for (const acc of accounts) {
      if (acc.type === 'ASSET' && acc.code.startsWith('11')) {
        cashBalanceMinor += acc.cachedBalanceMinor;
      }
    }

    let totalRevenueMinor = 0n;
    let totalExpenseMinor = 0n;
    const monthlyMap = new Map<string, { revenue: bigint; expense: bigint }>();
    const expenseByAccount = new Map<string, { code: string; name: string; amount: bigint }>();

    for (const line of lines) {
      const month = line.entry.entryDate.toISOString().slice(0, 7);
      const bucket = monthlyMap.get(month) ?? { revenue: 0n, expense: 0n };

      if (line.account.type === 'REVENUE') {
        const delta = line.direction === 'CREDIT' ? line.amountMinor : -line.amountMinor;
        totalRevenueMinor += delta;
        bucket.revenue += delta;
      } else if (line.account.type === 'EXPENSE') {
        const delta = line.direction === 'DEBIT' ? line.amountMinor : -line.amountMinor;
        totalExpenseMinor += delta;
        bucket.expense += delta;

        const exp = expenseByAccount.get(line.account.code) ?? {
          code: line.account.code,
          name: line.account.name,
          amount: 0n,
        };
        exp.amount += delta;
        expenseByAccount.set(line.account.code, exp);
      }

      monthlyMap.set(month, bucket);
    }

    const monthlyCashflow = [...monthlyMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([month, v]) => ({
        month,
        revenueMinor: v.revenue.toString(),
        expenseMinor: v.expense.toString(),
        netMinor: (v.revenue - v.expense).toString(),
      }));

    const expenseBreakdown = [...expenseByAccount.values()]
      .sort((a, b) => (b.amount > a.amount ? 1 : -1))
      .map((item) => ({
        code: item.code,
        name: item.name,
        amountMinor: item.amount.toString(),
      }));

    return {
      kpis: {
        cashBalanceMinor: cashBalanceMinor.toString(),
        totalRevenueMinor: totalRevenueMinor.toString(),
        totalExpenseMinor: totalExpenseMinor.toString(),
        netIncomeMinor: (totalRevenueMinor - totalExpenseMinor).toString(),
        unmatchedBankLines: unmatchedCount,
      },
      monthlyCashflow,
      expenseBreakdown,
    };
  }

  async getTrialBalance(workspaceId: string) {
    const accounts = await this.prisma.account.findMany({
      where: { workspaceId },
      orderBy: { code: 'asc' },
    });

    const sums = await this.prisma.journalLine.groupBy({
      by: ['accountId', 'direction'],
      where: { entry: { workspaceId, status: 'POSTED' } },
      _sum: { amountMinor: true },
    });

    const debitMap = new Map<string, bigint>();
    const creditMap = new Map<string, bigint>();
    for (const row of sums) {
      const amount = row._sum.amountMinor ?? 0n;
      if (row.direction === 'DEBIT') debitMap.set(row.accountId, amount);
      else creditMap.set(row.accountId, amount);
    }

    let grandDebit = 0n;
    let grandCredit = 0n;

    const rows = accounts.map((acc) => {
      const debit = debitMap.get(acc.id) ?? 0n;
      const credit = creditMap.get(acc.id) ?? 0n;
      grandDebit += debit;
      grandCredit += credit;
      return {
        accountId: acc.id,
        code: acc.code,
        name: acc.name,
        type: acc.type,
        debitMinor: debit.toString(),
        creditMinor: credit.toString(),
        netBalanceMinor: acc.cachedBalanceMinor.toString(),
      };
    });

    return {
      rows,
      totalDebitMinor: grandDebit.toString(),
      totalCreditMinor: grandCredit.toString(),
      isBalanced: grandDebit === grandCredit,
    };
  }

  async getProfitAndLoss(workspaceId: string, fromDate?: string, toDate?: string) {
    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (fromDate && /^\d{4}-\d{2}-\d{2}$/.test(fromDate)) {
      dateFilter.gte = new Date(`${fromDate}T00:00:00.000Z`);
    }
    if (toDate && /^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
      dateFilter.lte = new Date(`${toDate}T00:00:00.000Z`);
    }

    const lines = await this.prisma.journalLine.findMany({
      where: {
        entry: {
          workspaceId,
          status: 'POSTED',
          ...(Object.keys(dateFilter).length > 0 ? { entryDate: dateFilter } : {}),
        },
        account: { type: { in: ['REVENUE', 'EXPENSE'] } },
      },
      include: {
        account: { select: { code: true, name: true, type: true } },
      },
    });

    const revMap = new Map<string, { code: string; name: string; amount: bigint }>();
    const expMap = new Map<string, { code: string; name: string; amount: bigint }>();
    let totalRevenue = 0n;
    let totalExpense = 0n;

    for (const line of lines) {
      if (line.account.type === 'REVENUE') {
        const delta = line.direction === 'CREDIT' ? line.amountMinor : -line.amountMinor;
        totalRevenue += delta;
        const item = revMap.get(line.account.code) ?? {
          code: line.account.code,
          name: line.account.name,
          amount: 0n,
        };
        item.amount += delta;
        revMap.set(line.account.code, item);
      } else {
        const delta = line.direction === 'DEBIT' ? line.amountMinor : -line.amountMinor;
        totalExpense += delta;
        const item = expMap.get(line.account.code) ?? {
          code: line.account.code,
          name: line.account.name,
          amount: 0n,
        };
        item.amount += delta;
        expMap.set(line.account.code, item);
      }
    }

    const netIncome = totalRevenue - totalExpense;
    const profitMarginPct =
      totalRevenue > 0n ? Number((netIncome * 10000n) / totalRevenue) / 100 : 0;

    return {
      fromDate: fromDate ?? null,
      toDate: toDate ?? null,
      revenues: [...revMap.values()]
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((r) => ({ code: r.code, name: r.name, amountMinor: r.amount.toString() })),
      expenses: [...expMap.values()]
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((e) => ({ code: e.code, name: e.name, amountMinor: e.amount.toString() })),
      totalRevenueMinor: totalRevenue.toString(),
      totalExpenseMinor: totalExpense.toString(),
      netIncomeMinor: netIncome.toString(),
      profitMarginPct,
    };
  }
}
