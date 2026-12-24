import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

const require = createRequire(import.meta.url);

// Ensure 5,000-row CSV exists
const csvPath = path.resolve(process.cwd(), 'data', 'generated', 'large-5000-rows.csv');
if (!fs.existsSync(csvPath)) {
  execFileSync(process.execPath, ['scripts/generate-large-statement.mjs', '5000'], {
    stdio: 'inherit',
  });
}

// Import compiled matcher from apps/api/dist (run pnpm --filter @ledgerflow/api build first)
const matcherPath = path.resolve(
  process.cwd(),
  'apps',
  'api',
  'dist',
  'modules',
  'reconciliation',
  'reconciliation.matcher.js',
);
if (!fs.existsSync(matcherPath)) {
  console.error('Compiled matcher not found. Run `pnpm --filter @ledgerflow/api build` first.');
  process.exit(1);
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { parseStatementCsv, matchStatementRows } = require(matcherPath);

const csvText = fs.readFileSync(csvPath, 'utf8');

const t0 = performance.now();
const parsed = parseStatementCsv(csvText);
const t1 = performance.now();

// Create 1,000 synthetic ledger candidates aligned with a subset of rows
const candidates = parsed.rows.slice(0, 1000).map((row, idx) => ({
  id: `cand-${idx}`,
  entryNumber: `JE-BENCH-${idx}`,
  entryDate: row.transactionDate,
  description: row.description,
  referenceCode: idx % 2 === 0 ? row.referenceCode : null,
  bankImpactMinor: row.amountMinor,
}));

const t2 = performance.now();
const matches = matchStatementRows(parsed.rows, candidates);
const t3 = performance.now();

const parseMs = (t1 - t0).toFixed(1);
const matchMs = (t3 - t2).toFixed(1);
const totalMs = (t3 - t0).toFixed(1);

console.log(
  JSON.stringify(
    {
      rowsInCsv: parsed.totalDataRows,
      parsedRows: parsed.rows.length,
      skippedDuplicates: parsed.skippedDuplicates,
      errors: parsed.errors.length,
      candidateEntries: candidates.length,
      matchesFound: matches.length,
      parseMs: Number(parseMs),
      matchMs: Number(matchMs),
      totalMs: Number(totalMs),
    },
    null,
    2,
  ),
);
