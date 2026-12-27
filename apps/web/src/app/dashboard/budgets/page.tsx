'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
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

interface AccountItem {
  id: string;
  code: string;
  name: string;
  type: string;
}

export default function BudgetsPage() {
  const { profile, workspace, loading } = useWorkspaceSession();
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [expenseAccounts, setExpenseAccounts] = useState<AccountItem[]>([]);
  const [accountId, setAccountId] = useState('');
  const [period, setPeriod] = useState<'MONTHLY' | 'QUARTERLY'>('MONTHLY');
  const [limitAmountMinor, setLimitAmountMinor] = useState('15000000');
  const [alertThresholdPct, setAlertThresholdPct] = useState(80);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!workspace) return;
    const [budgetRows, accounts] = await Promise.all([
      apiRequest<BudgetRow[]>(`/workspaces/${workspace.id}/budgets`),
      apiRequest<AccountItem[]>(`/workspaces/${workspace.id}/accounts`),
    ]);
    setBudgets(budgetRows);
    const expenses = accounts.filter((a) => a.type === 'EXPENSE');
    setExpenseAccounts(expenses);
    setAccountId((prev) => prev || expenses[0]?.id || '');
  }, [workspace]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!workspace || !accountId) return;
    setError(null);
    const now = new Date();
    const periodStart = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
    try {
      await apiRequest(`/workspaces/${workspace.id}/budgets`, {
        method: 'POST',
        body: JSON.stringify({
          accountId,
          period,
          periodStart,
          limitAmountMinor,
          alertThresholdPct,
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu ngân sách');
    }
  }

  if (loading || !profile || !workspace) return null;

  return (
    <DashboardShell
      profile={profile}
      workspace={workspace}
      title="Ngân sách & Cảnh báo vượt hạn mức"
      subtitle="Theo dõi chi tiêu thực tế đối chiếu trực tiếp với bút toán POSTED trong kỳ."
    >
      <form
        onSubmit={handleSave}
        className="mb-6 grid gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:grid-cols-5"
      >
        <select
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white sm:col-span-2"
        >
          {expenseAccounts.map((acc) => (
            <option key={acc.id} value={acc.id}>
              {acc.code} — {acc.name}
            </option>
          ))}
        </select>
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value as 'MONTHLY' | 'QUARTERLY')}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
        >
          <option value="MONTHLY">Tháng</option>
          <option value="QUARTERLY">Quý</option>
        </select>
        <input
          required
          pattern="^[1-9][0-9]*$"
          value={limitAmountMinor}
          onChange={(e) => setLimitAmountMinor(e.target.value)}
          placeholder="Hạn mức"
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
        />
        <button
          type="submit"
          className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
        >
          Lưu hạn mức ({alertThresholdPct}%)
        </button>
        <label className="flex items-center gap-2 text-xs text-slate-400 sm:col-span-5">
          <span>Ngưỡng cảnh báo: {alertThresholdPct}%</span>
          <input
            type="range"
            min={50}
            max={100}
            step={5}
            value={alertThresholdPct}
            onChange={(e) => setAlertThresholdPct(Number(e.target.value))}
          />
        </label>
      </form>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-300">
          {error}
        </div>
      )}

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
