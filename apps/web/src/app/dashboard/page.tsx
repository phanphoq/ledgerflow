'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api-client';
import { formatMoney } from '@/lib/format';
import { useWorkspaceSession } from '@/lib/use-session';

interface OverviewResponse {
  kpis: {
    cashBalanceMinor: string;
    totalRevenueMinor: string;
    totalExpenseMinor: string;
    netIncomeMinor: string;
    unmatchedBankLines: number;
  };
  monthlyCashflow: Array<{
    month: string;
    revenueMinor: string;
    expenseMinor: string;
    netMinor: string;
  }>;
  expenseBreakdown: Array<{
    code: string;
    name: string;
    amountMinor: string;
  }>;
}

export default function DashboardPage() {
  const { profile, workspace, loading } = useWorkspaceSession();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const chartBoxRef = useRef<HTMLDivElement | null>(null);
  const [chartWidth, setChartWidth] = useState(0);

  useEffect(() => {
    const el = chartBoxRef.current;
    if (!el) return;
    const measure = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 0) setChartWidth(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [loading, workspace]);

  useEffect(() => {
    if (!workspace) return;
    apiRequest<OverviewResponse>(`/workspaces/${workspace.id}/analytics/overview`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Không tải được dữ liệu'));
  }, [workspace]);

  if (loading || !profile || !workspace) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
        Đang tải workspace...
      </main>
    );
  }

  const chartRows =
    data?.monthlyCashflow.map((m) => ({
      month: m.month,
      revenue: Number(BigInt(m.revenueMinor)) / 1_000_000,
      expense: Number(BigInt(m.expenseMinor)) / 1_000_000,
    })) ?? [];

  const totalExpenseNum = data ? Number(BigInt(data.kpis.totalExpenseMinor)) : 0;

  return (
    <DashboardShell
      profile={profile}
      workspace={workspace}
      title="Tổng quan tài chính"
      subtitle="Phân tích dòng tiền, doanh thu và chi phí thời gian thực từ sổ cái kép."
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <p className="text-xs text-slate-400">Số dư tiền &amp; ngân hàng</p>
          <p className="mt-2 text-xl font-bold text-white">
            {data ? formatMoney(data.kpis.cashBalanceMinor, workspace.baseCurrency) : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <p className="text-xs text-slate-400">Tổng doanh thu (Posted)</p>
          <p className="mt-2 text-xl font-bold text-emerald-400">
            {data ? formatMoney(data.kpis.totalRevenueMinor, workspace.baseCurrency) : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <p className="text-xs text-slate-400">Tổng chi phí (Posted)</p>
          <p className="mt-2 text-xl font-bold text-rose-400">
            {data ? formatMoney(data.kpis.totalExpenseMinor, workspace.baseCurrency) : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <p className="text-xs text-slate-400">Dòng sao kê chờ đối soát</p>
          <p className="mt-2 text-xl font-bold text-amber-300">
            {data ? data.kpis.unmatchedBankLines : '—'}
          </p>
          <Link href="/dashboard/reconcile" className="mt-1 inline-block text-xs text-emerald-400 hover:underline">
            Mở bàn đối soát →
          </Link>
        </div>
      </section>

      <section className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Doanh thu vs Chi phí (6 tháng)</h2>
            <span className="text-xs text-slate-500">Đơn vị: triệu VND</span>
          </div>
          <div ref={chartBoxRef} className="h-72 w-full min-w-0">
            {chartRows.length > 0 && chartWidth > 0 ? (
              <BarChart
                width={chartWidth}
                height={288}
                data={chartRows}
                barGap={6}
                barCategoryGap="24%"
                margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip
                  cursor={{ fill: '#1e293b', opacity: 0.45 }}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Bar
                  dataKey="revenue"
                  name="Doanh thu"
                  fill="#10b981"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="expense"
                  name="Chi phí"
                  fill="#f43f5e"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            ) : (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-slate-800 text-xs text-slate-500">
                Đang tải biểu đồ dòng tiền...
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h2 className="mb-4 text-sm font-semibold text-white">Cơ cấu chi phí</h2>
          <div className="space-y-3">
            {data?.expenseBreakdown.map((item) => {
              const pct =
                totalExpenseNum > 0
                  ? Math.round((Number(BigInt(item.amountMinor)) / totalExpenseNum) * 100)
                  : 0;
              return (
                <div key={item.code}>
                  <div className="flex justify-between text-xs">
                    <span className="truncate text-slate-300">{item.name}</span>
                    <span className="font-medium text-white">{pct}%</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {formatMoney(item.amountMinor, workspace.baseCurrency)}
                  </p>
                </div>
              );
            })}
            {data && data.expenseBreakdown.length === 0 && (
              <p className="text-xs text-slate-500">Chưa có dữ liệu chi phí.</p>
            )}
          </div>
        </div>
      </section>
    </DashboardShell>
  );
}
