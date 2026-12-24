'use client';

import { useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api-client';
import { formatMoney } from '@/lib/format';
import { useWorkspaceSession } from '@/lib/use-session';

interface BudgetRow {
  id: string;
  accountCode: string;
  accountName: string;
  period: string;
  periodStart: string;
  limitAmountMinor: string;
  spentAmountMinor: string;
  alertThresholdPct: number;
  utilizationPct: number;
  isOverThreshold: boolean;
}

export default function BudgetsPage() {
  const { profile, workspace, loading } = useWorkspaceSession();
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);

  useEffect(() => {
    if (!workspace) return;
    apiRequest<BudgetRow[]>(`/workspaces/${workspace.id}/budgets`).then(setBudgets);
  }, [workspace]);

  if (loading || !profile || !workspace) return null;

  return (
    <DashboardShell
      profile={profile}
      workspace={workspace}
      title="Ngân sách & Cảnh báo vượt hạn mức"
      subtitle="Theo dõi chi tiêu thực tế đối chiếu trực tiếp với bút toán POSTED trong kỳ."
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {budgets.map((b) => (
          <div key={b.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-xs text-slate-400">
                  {b.accountCode} · {b.period} ({b.periodStart})
                </p>
                <p className="mt-1 text-sm font-semibold text-white">{b.accountName}</p>
              </div>
              {b.isOverThreshold && (
                <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[11px] text-rose-300">
                  Cảnh báo
                </span>
              )}
            </div>

            <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full ${b.isOverThreshold ? 'bg-rose-500' : 'bg-emerald-500'}`}
                style={{ width: `${Math.min(100, Math.max(0, b.utilizationPct))}%` }}
              />
            </div>

            <div className="mt-2 flex justify-between text-xs text-slate-400">
              <span>Đã chi: {formatMoney(b.spentAmountMinor, workspace.baseCurrency)}</span>
              <span>{b.utilizationPct.toFixed(1)}%</span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Hạn mức: {formatMoney(b.limitAmountMinor, workspace.baseCurrency)} (ngưỡng báo:{' '}
              {b.alertThresholdPct}%)
            </p>
          </div>
        ))}
        {budgets.length === 0 && (
          <p className="text-sm text-slate-400">Chưa có ngân sách nào được thiết lập.</p>
        )}
      </div>
    </DashboardShell>
  );
}
