import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AnalyticsService } from '../analytics/analytics.service';

function csvCell(value: string | number | bigint | null | undefined, neutralize = true): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = neutralize && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

@Injectable()
export class ExportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: AnalyticsService,
  ) {}

  async exportLedgerCsv(workspaceId: string): Promise<string> {
    const entries = await this.prisma.journalEntry.findMany({
      where: { workspaceId },
      include: {
        lines: { include: { account: { select: { code: true, name: true } } } },
      },
      orderBy: [{ entryDate: 'asc' }, { entryNumber: 'asc' }],
    });

    const header = [
      'entry_number',
      'entry_date',
      'status',
      'reference_code',
      'description',
      'account_code',
      'account_name',
      'direction',
      'amount_minor',
      'currency',
    ].join(',');

    const rows: string[] = [header];
    for (const e of entries) {
      const dateStr = e.entryDate.toISOString().slice(0, 10);
      for (const l of e.lines) {
        rows.push(
          [
            csvCell(e.entryNumber),
            csvCell(dateStr),
            csvCell(e.status),
            csvCell(e.referenceCode),
            csvCell(e.description),
            csvCell(l.account.code),
            csvCell(l.account.name),
            csvCell(l.direction),
            csvCell(l.amountMinor, false),
            csvCell(l.currency),
          ].join(','),
        );
      }
    }
    return `${rows.join('\n')}\n`;
  }

  async exportTrialBalanceCsv(workspaceId: string): Promise<string> {
    const tb = await this.analytics.getTrialBalance(workspaceId);
    const header = ['code', 'name', 'type', 'debit_minor', 'credit_minor', 'net_balance_minor'].join(
      ',',
    );
    const rows = tb.rows.map((r) =>
      [
        csvCell(r.code),
        csvCell(r.name),
        csvCell(r.type),
        csvCell(r.debitMinor, false),
        csvCell(r.creditMinor, false),
        csvCell(r.netBalanceMinor, false),
      ].join(','),
    );
    rows.push(
      [
        csvCell('TOTAL'),
        csvCell(tb.isBalanced ? 'BALANCED' : 'UNBALANCED'),
        csvCell(''),
        csvCell(tb.totalDebitMinor, false),
        csvCell(tb.totalCreditMinor, false),
        csvCell('0', false),
      ].join(','),
    );
    return `${[header, ...rows].join('\n')}\n`;
  }
}
