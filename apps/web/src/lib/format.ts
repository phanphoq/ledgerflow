'use client';

import { formatMinorMoney, SupportedCurrency } from '@ledgerflow/shared';

export function formatMoney(amountMinor: string | bigint, currency: string = 'VND'): string {
  const cur: SupportedCurrency = currency === 'USD' ? 'USD' : 'VND';
  return formatMinorMoney(typeof amountMinor === 'bigint' ? amountMinor : BigInt(amountMinor), cur);
}
