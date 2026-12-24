import { describe, expect, it } from 'vitest';
import { computeNetBalanceMinor, isBalancedJournal, parseMoneyToMinor } from './money';
import { createJournalEntrySchema } from './schemas';

describe('parseMoneyToMinor', () => {
  it('parses VND integer amounts accurately', () => {
    expect(parseMoneyToMinor('150,000', 'VND')).toBe(150000n);
    expect(() => parseMoneyToMinor('150.5', 'VND')).toThrow();
  });

  it('parses USD decimal strings without float error', () => {
    expect(parseMoneyToMinor('19.99', 'USD')).toBe(1999n);
    expect(parseMoneyToMinor('0.1', 'USD') + parseMoneyToMinor('0.2', 'USD')).toBe(30n);
    expect(() => parseMoneyToMinor('1.234', 'USD')).toThrow();
  });
});

describe('double-entry balance helpers', () => {
  it('accepts balanced entries and rejects unbalanced ones', () => {
    expect(
      isBalancedJournal([
        { direction: 'DEBIT', amountMinor: 500000n },
        { direction: 'CREDIT', amountMinor: 200000n },
        { direction: 'CREDIT', amountMinor: 300000n },
      ]),
    ).toBe(true);

    expect(
      computeNetBalanceMinor([
        { direction: 'DEBIT', amountMinor: 500000n },
        { direction: 'CREDIT', amountMinor: 499999n },
      ]),
    ).toBe(1n);
  });

  it('validates schema balance check', () => {
    const result = createJournalEntrySchema.safeParse({
      entryDate: '2026-12-01',
      description: 'Test unbalanced',
      lines: [
        { accountId: '11111111-1111-4111-8111-111111111111', direction: 'DEBIT', amountMinor: '1000' },
        { accountId: '22222222-2222-4222-8222-222222222222', direction: 'CREDIT', amountMinor: '999' },
      ],
    });
    expect(result.success).toBe(false);
  });
});
