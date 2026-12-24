import { matchStatementRows, parseStatementCsv } from './reconciliation.matcher';

describe('reconciliation CSV parser & matcher', () => {
  it('parses valid rows, deduplicates identical rows, and records malformed row errors', () => {
    const csv = [
      'transaction_date,description,reference_code,amount_minor,currency',
      '2026-07-06,CK goi SaaS thang 7,SAAS-202607,85000000,VND',
      '2026-07-06,CK goi SaaS thang 7,SAAS-202607,85000000,VND',
      'bad-date,Broken row,ERR-1,abc,VND',
    ].join('\n');

    const result = parseStatementCsv(csv);
    expect(result.rows).toHaveLength(1);
    expect(result.skippedDuplicates).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].rowNumber).toBe(4);
  });

  it('produces EXACT and FUZZY matches without double-matching entries', () => {
    const csv = [
      'transaction_date,description,reference_code,amount_minor,currency',
      '2026-07-05,Thu doanh thu goi SaaS,SAAS-202607,85000000,VND',
      '2026-07-16,Thanh toan hoa don AWS,-,-9500000,VND',
      '2026-07-28,Phi SMS banking chua ghi so,SMS-01,-55000,VND',
    ].join('\n');
    const parsed = parseStatementCsv(csv);

    const candidates = [
      {
        id: 'e1',
        entryNumber: 'JE-001',
        entryDate: '2026-07-05',
        description: 'Thu doanh thu goi SaaS thang',
        referenceCode: 'SAAS-202607',
        bankImpactMinor: 85_000_000n,
      },
      {
        id: 'e2',
        entryNumber: 'JE-002',
        entryDate: '2026-07-15',
        description: 'Thanh toan hoa don AWS & SaaS tools',
        referenceCode: 'AWS-202607',
        bankImpactMinor: -9_500_000n,
      },
    ];

    const matches = matchStatementRows(parsed.rows, candidates);
    expect(matches).toHaveLength(2);
    expect(matches.find((m) => m.entryId === 'e1')).toMatchObject({
      matchType: 'EXACT',
      confidence: 100,
    });
    expect(matches.find((m) => m.entryId === 'e2')?.matchType).toBe('FUZZY');
    expect(matches.find((m) => m.entryId === 'e2')?.confidence).toBeGreaterThanOrEqual(55);
  });
});
