import { AccountType, EntryDirection } from '@prisma/client';
import { computeCanonicalRequestHash, computeNormalDelta } from './ledger.utils';

describe('ledger utils', () => {
  it('computes signed normal deltas for all 5 accounting types', () => {
    expect(computeNormalDelta(AccountType.ASSET, EntryDirection.DEBIT, 100n)).toBe(100n);
    expect(computeNormalDelta(AccountType.ASSET, EntryDirection.CREDIT, 100n)).toBe(-100n);
    expect(computeNormalDelta(AccountType.EXPENSE, EntryDirection.DEBIT, 50n)).toBe(50n);
    expect(computeNormalDelta(AccountType.REVENUE, EntryDirection.CREDIT, 200n)).toBe(200n);
    expect(computeNormalDelta(AccountType.LIABILITY, EntryDirection.CREDIT, 75n)).toBe(75n);
    expect(computeNormalDelta(AccountType.EQUITY, EntryDirection.DEBIT, 25n)).toBe(-25n);
  });

  it('produces identical SHA-256 request hashes regardless of key ordering', () => {
    const h1 = computeCanonicalRequestHash({ b: 2, a: 1, nested: { y: '2', x: '1' } });
    const h2 = computeCanonicalRequestHash({ nested: { x: '1', y: '2' }, a: 1, b: 2 });
    const h3 = computeCanonicalRequestHash({ a: 1, b: 3, nested: { x: '1', y: '2' } });

    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});
