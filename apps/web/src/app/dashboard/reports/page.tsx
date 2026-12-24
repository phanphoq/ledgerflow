'use client';

import { useEffect, useState } from 'react';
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

export default function ReportsPage() {
  const { profile, workspace, loading } = useWorkspaceSession();
  const [tb, setTb] = useState<TrialBalance | null>(null);

  useEffect(() => {
    if (!workspace) return;
    apiRequest<TrialBalance>(`/workspaces/${workspace.id}/analytics/trial-balance`).then(setTb);
  }, [workspace]);

  if (loading || !profile || !workspace) return null;

  return (
    <DashboardShell
      profile={profile}
      workspace={workspace}
      title="Bảng cân đối thử (Trial Balance) & Xuất CSV"
      subtitle="Kiểm chứng toàn hệ thống: tổng phát sinh Nợ (DEBIT) luôn bằng tổng phát sinh Có (CREDIT)."
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          {tb && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                tb.isBalanced
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-rose-500/15 text-rose-300'
              }`}
            >
              {tb.isBalanced
                ? '✓ Sổ cái cân bằng (SUM DEBIT == SUM CREDIT)'
                : '⚠ Phát hiện chênh lệch sổ cái'}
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
    </DashboardShell>
  );
}
