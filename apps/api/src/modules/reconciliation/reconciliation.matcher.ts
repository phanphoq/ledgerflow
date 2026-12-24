import { createHash } from 'node:crypto';

export interface ParsedStatementRow {
  rowNumber: number;
  transactionDate: string; // YYYY-MM-DD
  description: string;
  referenceCode: string | null;
  amountMinor: bigint;
  currency: string;
  dedupeHash: string;
}

export interface RowParseError {
  rowNumber: number;
  reason: string;
  raw: string;
}

export interface MatchableJournalCandidate {
  id: string;
  entryNumber: string;
  entryDate: string; // YYYY-MM-DD
  description: string;
  referenceCode: string | null;
  /** Net cash/bank impact in minor units: positive inflow (DEBIT cash), negative outflow (CREDIT cash) */
  bankImpactMinor: bigint;
}

export interface ScoredMatch {
  statementRowIndex: number;
  entryId: string;
  matchType: 'EXACT' | 'FUZZY';
  confidence: number;
}

function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

export function computeStatementDedupeHash(row: {
  transactionDate: string;
  description: string;
  referenceCode: string | null;
  amountMinor: bigint;
  currency: string;
}): string {
  const normalized = [
    row.transactionDate,
    row.amountMinor.toString(),
    row.currency.toUpperCase(),
    (row.referenceCode ?? '').trim().toLowerCase(),
    row.description.trim().toLowerCase().replace(/\s+/g, ' '),
  ].join('|');
  return createHash('sha256').update(normalized).digest('hex');
}

export function parseStatementCsv(csvText: string): {
  rows: ParsedStatementRow[];
  errors: RowParseError[];
  skippedDuplicates: number;
  totalDataRows: number;
} {
  const rawLines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length === 0) {
    return {
      rows: [],
      errors: [{ rowNumber: 1, reason: 'CSV file is empty', raw: '' }],
      skippedDuplicates: 0,
      totalDataRows: 0,
    };
  }

  const header = splitCsvLine(rawLines[0]).map((h) => h.toLowerCase());
  const dateIdx = header.indexOf('transaction_date');
  const descIdx = header.indexOf('description');
  const refIdx = header.indexOf('reference_code');
  const amtIdx = header.indexOf('amount_minor');
  const curIdx = header.indexOf('currency');

  if (dateIdx < 0 || descIdx < 0 || amtIdx < 0) {
    return {
      rows: [],
      errors: [
        {
          rowNumber: 1,
          reason: 'Missing required columns (transaction_date, description, amount_minor)',
          raw: rawLines[0],
        },
      ],
      skippedDuplicates: 0,
      totalDataRows: 0,
    };
  }

  const rows: ParsedStatementRow[] = [];
  const errors: RowParseError[] = [];
  const seenHashes = new Set<string>();
  let skippedDuplicates = 0;

  for (let i = 1; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const rowNumber = i + 1;
    const cols = splitCsvLine(raw);

    const transactionDate = cols[dateIdx] ?? '';
    const description = cols[descIdx] ?? '';
    const referenceCode = refIdx >= 0 && cols[refIdx] ? cols[refIdx] : null;
    const amountRaw = cols[amtIdx] ?? '';
    const currency = (curIdx >= 0 && cols[curIdx] ? cols[curIdx] : 'VND').toUpperCase();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(transactionDate)) {
      errors.push({ rowNumber, reason: `Invalid date format: "${transactionDate}"`, raw });
      continue;
    }
    if (!description) {
      errors.push({ rowNumber, reason: 'Missing description', raw });
      continue;
    }
    if (!/^-?[1-9]\d*$/.test(amountRaw)) {
      errors.push({ rowNumber, reason: `Invalid non-zero integer amount: "${amountRaw}"`, raw });
      continue;
    }

    const amountMinor = BigInt(amountRaw);
    const dedupeHash = computeStatementDedupeHash({
      transactionDate,
      description,
      referenceCode,
      amountMinor,
      currency,
    });

    if (seenHashes.has(dedupeHash)) {
      skippedDuplicates++;
      continue;
    }
    seenHashes.add(dedupeHash);

    rows.push({
      rowNumber,
      transactionDate,
      description: description.slice(0, 255),
      referenceCode: referenceCode ? referenceCode.slice(0, 80) : null,
      amountMinor,
      currency: currency.slice(0, 3),
      dedupeHash,
    });
  }

  return {
    rows,
    errors,
    skippedDuplicates,
    totalDataRows: rawLines.length - 1,
  };
}

function daysBetween(isoA: string, isoB: string): number {
  const a = Date.parse(`${isoA}T00:00:00Z`);
  const b = Date.parse(`${isoB}T00:00:00Z`);
  return Math.round(Math.abs(a - b) / 86_400_000);
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2),
  );
}

function jaccardSimilarity(a: string, b: string): number {
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;

  let overlap = 0;
  for (const token of setA) {
    if (setB.has(token)) overlap++;
  }
  return overlap / (setA.size + setB.size - overlap);
}

/**
 * Two-tier reconciliation matcher preventing 1-to-many double assignments:
 *  - EXACT (100): same amount + same reference OR same amount + same date.
 *  - FUZZY (55–90): same amount within ±3 calendar days + reference/description overlap.
 */
export function matchStatementRows(
  rows: readonly ParsedStatementRow[],
  candidates: readonly MatchableJournalCandidate[],
): ScoredMatch[] {
  const usedEntryIds = new Set<string>();
  const usedRowIndices = new Set<number>();
  const matches: ScoredMatch[] = [];

  // Pass 1: EXACT matches
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const exactCandidate = candidates.find((c) => {
      if (usedEntryIds.has(c.id)) return false;
      if (c.bankImpactMinor !== row.amountMinor) return false;
      const sameRef =
        row.referenceCode &&
        c.referenceCode &&
        row.referenceCode.toLowerCase() === c.referenceCode.toLowerCase();
      const sameDate = c.entryDate === row.transactionDate;
      return Boolean(sameRef && sameDate) || (sameDate && !row.referenceCode);
    });

    if (exactCandidate) {
      usedRowIndices.add(i);
      usedEntryIds.add(exactCandidate.id);
      matches.push({
        statementRowIndex: i,
        entryId: exactCandidate.id,
        matchType: 'EXACT',
        confidence: 100,
      });
    }
  }

  // Pass 2: FUZZY matches (amount equal, date skew <= 3 days, ref match or text overlap)
  for (let i = 0; i < rows.length; i++) {
    if (usedRowIndices.has(i)) continue;
    const row = rows[i];

    let bestCandidate: MatchableJournalCandidate | null = null;
    let bestScore = 0;

    for (const c of candidates) {
      if (usedEntryIds.has(c.id)) continue;
      if (c.bankImpactMinor !== row.amountMinor) continue;
      const dayDiff = daysBetween(row.transactionDate, c.entryDate);
      if (dayDiff > 3) continue;

      const refMatch =
        row.referenceCode &&
        c.referenceCode &&
        row.referenceCode.toLowerCase() === c.referenceCode.toLowerCase();
      const sim = jaccardSimilarity(row.description, c.description);

      const score = refMatch ? 90 - dayDiff * 3 : Math.round(55 + (3 - dayDiff) * 5 + sim * 20);
      if (score >= 55 && score > bestScore) {
        bestScore = Math.min(95, score);
        bestCandidate = c;
      }
    }

    if (bestCandidate) {
      usedRowIndices.add(i);
      usedEntryIds.add(bestCandidate.id);
      matches.push({
        statementRowIndex: i,
        entryId: bestCandidate.id,
        matchType: 'FUZZY',
        confidence: bestScore,
      });
    }
  }

  return matches;
}
