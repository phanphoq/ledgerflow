'use client';

import { useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest, downloadAuthenticatedCsv } from '@/lib/api-client';
import { formatMoney } from '@/lib/format';
import { useWorkspaceSession } from '@/lib/use-session';

interface TrialBalance {
  rows: Array<{
    accountId: string;
    code: string;
    name: string;
    type: string;
    debitMinor: string;
    creditMinor: string;
    netBalanceMinor: string;
  }>;
  totalDebitMinor: string;
  totalCreditMinor: string;
  isBalanced: boolean;
}

interface ProfitAndLoss {
  revenues: Array<{ code: string; name: string; amountMinor: string }>;
  expenses: Array<{ code: string; name: string; amountMinor: string }>;
  totalRevenueMinor: string;
  totalExpenseMinor: string;
  netIncomeMinor: string;
  profitMarginPct: number;
}

export default function ReportsPage() {
  const { profile, workspace, loading } = useWorkspaceSession();
  const [tab, setTab] = useState<'tb' | 'pnl'>('tb');
  const [tb, setTb] = useState<TrialBalance | null>(null);
  const [pnl, setPnl] = useState<ProfitAndLoss | null>(null);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const loadReports = useCallback(async () => {
    if (!workspace) return;
    const qs = new URLSearchParams();
    if (fromDate) qs.set('fromDate', fromDate);
    if (toDate) qs.set('toDate', toDate);

    const [tbData, pnlData] = await Promise.all([
      apiRequest<TrialBalance>(`/workspaces/${workspace.id}/analytics/trial-balance`),
      apiRequest<ProfitAndLoss>(`/workspaces/${workspace.id}/analytics/pnl?${qs.toString()}`),
    ]);
    setTb(tbData);
    setPnl(pnlData);
  }, [workspace, fromDate, toDate]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  if (loading || !profile || !workspace) return null;

  return (
    <DashboardShell
      profile={profile}
      workspace={workspace}
      title="Báo cáo tài chính & Xuất CSV"
      subtitle="Bảng cân đối thử (Trial Balance) và Báo cáo kết quả kinh doanh (Profit & Loss)."
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('tb')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'tb' ? 'bg-emerald-500 text-slate-950' : 'border border-slate-700 text-slate-300'
            }`}
          >
            Trial Balance
          </button>
          <button
            type="button"
            onClick={() => setTab('pnl')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'pnl' ? 'bg-emerald-500 text-slate-950' : 'border border-slate-700 text-slate-300'
            }`}
          >
            Profit &amp; Loss (P&amp;L)
          </button>
          {tb && tab === 'tb' && (
            <span
              className={`ml-2 rounded-full px-3 py-1 text-xs font-semibold ${
                tb.isBalanced
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-rose-500/15 text-rose-300'
              }`}
            >
              {tb.isBalanced ? '✓ Cân bằng (DEBIT == CREDIT)' : '⚠ Lệch'}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              void downloadAuthenticatedCsv(
                `/workspaces/${workspace.id}/exports/ledger.csv`,
                'ledgerflow-ledger.csv',
              )
            }
            className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
          >
            Xuất Sổ cái CSV
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadAuthenticatedCsv(
                `/workspaces/${workspace.id}/exports/trial-balance.csv`,
                'ledgerflow-trial-balance.csv',
              )
            }
            className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Xuất Trial Balance CSV
          </button>
        </div>
      </div>

      {tab === 'tb' ? (
        <div className="overflow-hidden rounded-xl border border-slate-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-900 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Tài khoản</th>
                <th className="px-4 py-3">Nhóm</th>
                <th className="px-4 py-3 text-right">Tổng Nợ (DEBIT)</th>
                <th className="px-4 py-3 text-right">Tổng Có (CREDIT)</th>
                <th className="px-4 py-3 text-right">Số dư ròng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-950/60">
              {tb?.rows.map((r) => (
                <tr key={r.accountId}>
                  <td className="px-4 py-2.5">
                    <span className="mr-2 font-mono text-xs text-emerald-400">{r.code}</span>
                    <span className="text-white">{r.name}</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-400">{r.type}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs text-emerald-300">
                    {formatMoney(r.debitMinor, workspace.baseCurrency)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs text-sky-300">
                    {formatMoney(r.creditMinor, workspace.baseCurrency)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs text-white">
                    {formatMoney(r.netBalanceMinor, workspace.baseCurrency)}
                  </td>
                </tr>
              ))}
            </tbody>
            {tb && (
              <tfoot className="bg-slate-900 font-semibold text-white">
                <tr>
                  <td className="px-4 py-3" colSpan={2}>
                    Tổng cộng
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-emerald-300">
                    {formatMoney(tb.totalDebitMinor, workspace.baseCurrency)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-sky-300">
                    {formatMoney(tb.totalCreditMinor, workspace.baseCurrency)}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-emerald-400">
                    {tb.isBalanced ? '0' : 'LỆCH'}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-xs">
            <label className="flex items-center gap-2 text-slate-400">
              <span>Từ ngày</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
              />
            </label>
            <label className="flex items-center gap-2 text-slate-400">
              <span>Đến ngày</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white"
              />
            </label>
          </div>

          {pnl && (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
                <h3 className="text-sm font-semibold text-emerald-300">Doanh thu (REVENUE)</h3>
                <div className="mt-3 space-y-2 text-xs">
                  {pnl.revenues.map((r) => (
                    <div key={r.code} className="flex justify-between">
                      <span className="text-slate-300">
                        <code className="mr-1 text-slate-500">{r.code}</code> {r.name}
                      </span>
                      <span className="font-mono text-white">
                        {formatMoney(r.amountMinor, workspace.baseCurrency)}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between border-t border-slate-800 pt-2 font-semibold">
                    <span>Tổng doanh thu</span>
                    <span className="font-mono text-emerald-300">
                      {formatMoney(pnl.totalRevenueMinor, workspace.baseCurrency)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
                <h3 className="text-sm font-semibold text-rose-300">Chi phí (EXPENSE)</h3>
                <div className="mt-3 space-y-2 text-xs">
                  {pnl.expenses.map((e) => (
                    <div key={e.code} className="flex justify-between">
                      <span className="text-slate-300">
                        <code className="mr-1 text-slate-500">{e.code}</code> {e.name}
                      </span>
                      <span className="font-mono text-white">
                        {formatMoney(e.amountMinor, workspace.baseCurrency)}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between border-t border-slate-800 pt-2 font-semibold">
                    <span>Tổng chi phí</span>
                    <span className="font-mono text-rose-300">
                      {formatMoney(pnl.totalExpenseMinor, workspace.baseCurrency)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 md:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs uppercase text-emerald-200">Lợi nhuận ròng (Net Income)</p>
                    <p className="mt-1 text-2xl font-bold text-white">
                      {formatMoney(pnl.netIncomeMinor, workspace.baseCurrency)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-emerald-200">Biên lợi nhuận ròng</p>
                    <p className="mt-1 text-xl font-bold text-emerald-300">
                      {pnl.profitMarginPct.toFixed(1)}%
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
