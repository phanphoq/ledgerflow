export type SupportedCurrency = 'VND' | 'USD';
export type EntryDirection = 'DEBIT' | 'CREDIT';

const MINOR_UNIT_EXPONENTS: Record<SupportedCurrency, number> = {
  VND: 0,
  USD: 2,
};

export interface BalanceLine {
  direction: EntryDirection;
  amountMinor: bigint;
}

/**
 * Parse a decimal string (e.g. "125.50" USD or "150000" VND) into integer minor units
 * without ever converting through IEEE-754 floating point.
 */
export function parseMoneyToMinor(input: string, currency: SupportedCurrency): bigint {
  const normalized = input.trim().replaceAll(',', '');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    throw new Error(`Invalid monetary string: "${input}"`);
  }

  const isNegative = normalized.startsWith('-');
  const unsigned = isNegative ? normalized.slice(1) : normalized;
  const [intPart, fracPart = ''] = unsigned.split('.');
  const exponent = MINOR_UNIT_EXPONENTS[currency];

  if (fracPart.length > exponent) {
    throw new Error(
      `Too many decimal digits for ${currency} (max ${exponent}, got ${fracPart.length})`,
    );
  }

  const paddedFrac = fracPart.padEnd(exponent, '0');
  const combined = BigInt(`${intPart}${paddedFrac}`);
  return isNegative ? -combined : combined;
}

/**
 * Format integer minor units for UI display using Intl.NumberFormat.
 * Note: For extremely large amounts (> Number.MAX_SAFE_INTEGER), prefer string formatting.
 */
export function formatMinorMoney(amountMinor: bigint, currency: SupportedCurrency): string {
  const exponent = MINOR_UNIT_EXPONENTS[currency];
  const locale = currency === 'VND' ? 'vi-VN' : 'en-US';
  const divisor = 10 ** exponent;
  const numericValue = Number(amountMinor) / divisor;

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: exponent,
    maximumFractionDigits: exponent,
  }).format(numericValue);
}

/**
 * Returns (SUM(DEBIT) - SUM(CREDIT)). Balanced entries strictly equal 0n.
 */
export function computeNetBalanceMinor(lines: readonly BalanceLine[]): bigint {
  return lines.reduce((acc, line) => {
    if (line.amountMinor <= 0n) {
      throw new Error('Journal line amount must be strictly positive');
    }
    return line.direction === 'DEBIT' ? acc + line.amountMinor : acc - line.amountMinor;
  }, 0n);
}

export function isBalancedJournal(lines: readonly BalanceLine[]): boolean {
  if (lines.length < 2) return false;
  return computeNetBalanceMinor(lines) === 0n;
}
