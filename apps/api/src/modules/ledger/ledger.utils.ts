import { AccountType, EntryDirection } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';

export function computeNormalDelta(
  accountType: AccountType,
  direction: EntryDirection,
  amountMinor: bigint,
): bigint {
  // Assets & Expenses increase on DEBIT; Liabilities, Equity & Revenue increase on CREDIT
  const isDebitNormal = accountType === AccountType.ASSET || accountType === AccountType.EXPENSE;
  if (isDebitNormal) {
    return direction === EntryDirection.DEBIT ? amountMinor : -amountMinor;
  }
  return direction === EntryDirection.CREDIT ? amountMinor : -amountMinor;
}

export function computeCanonicalRequestHash(payload: unknown): string {
  const canonical = JSON.stringify(payload, (_key, val) => {
    if (typeof val === 'bigint') return val.toString();
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      return Object.keys(val as Record<string, unknown>)
        .sort()
        .reduce<Record<string, unknown>>((acc, k) => {
          acc[k] = (val as Record<string, unknown>)[k];
          return acc;
        }, {});
    }
    return val;
  });
  return createHash('sha256').update(canonical).digest('hex');
}

export function generateEntryNumber(entryDate: string, prefix = 'JE'): string {
  const ym = entryDate.replaceAll('-', '').slice(0, 6);
  const rand = randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${ym}-${rand}`;
}

export function parseUtcDateOnly(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
