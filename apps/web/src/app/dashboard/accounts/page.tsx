'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api-client';
import { formatMoney } from '@/lib/format';
import { useWorkspaceSession } from '@/lib/use-session';

interface AccountRow {
  id: string;
  code: string;
  name: string;
  type: string;
  description: string | null;
  cachedBalanceMinor: string;
  isActive: boolean;
}

interface AccountStatement {
  account: AccountRow;
  computedBalanceMinor: string;
  items: Array<{
    lineId: string;
    entryNumber: string;
    entryDate: string;
    description: string;
    direction: 'DEBIT' | 'CREDIT';
    amountMinor: string;
    deltaMinor: string;
    runningBalanceMinor: string;
  }>;
}

export default function AccountsPage() {
  const { profile, workspace, loading } = useWorkspaceSession();
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState('EXPENSE');
  const [error, setError] = useState<string | null>(null);
  const [statement, setStatement] = useState<AccountStatement | null>(null);

  const load = useCallback(async () => {
    if (!workspace) return;
    const rows = await apiRequest<AccountRow[]>(`/workspaces/${workspace.id}/accounts`);
    setAccounts(rows);
  }, [workspace]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!workspace) return;
    setError(null);
    try {
      await apiRequest(`/workspaces/${workspace.id}/accounts`, {
        method: 'POST',
        body: JSON.stringify({ code: code.toUpperCase(), name, type }),
      });
      setCode('');
      setName('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo tài khoản');
    }
  }

  async function openStatement(accountId: string) {
    if (!workspace) return;
    const detail = await apiRequest<AccountStatement>(
      `/workspaces/${workspace.id}/accounts/${accountId}/statement`,
    );
    setStatement(detail);
  }

  if (loading || !profile || !workspace) return null;

  return (
    <DashboardShell
      profile={profile}
      workspace={workspace}
      title="Hệ thống tài khoản (Chart of Accounts)"
      subtitle="Bấm vào từng tài khoản để xem sao kê biến động và số dư lũy kế (running balance)."
    >
      <form
        onSubmit={handleCreate}
        className="mb-6 grid gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:grid-cols-4"
      >
        <input
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Mã (vd: 5160)"
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
        />
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Tên tài khoản"
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
        />
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
        >
          {['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'].map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
        >
          + Thêm tài khoản
        </button>
      </form>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-800">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-900 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Mã</th>
              <th className="px-4 py-3">Tên tài khoản</th>
              <th className="px-4 py-3">Nhóm</th>
              <th className="px-4 py-3 text-right">Số dư hiện tại</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 bg-slate-950/60">
            {accounts.map((acc) => (
              <tr
                key={acc.id}
                onClick={() => void openStatement(acc.id)}
                className="cursor-pointer transition hover:bg-slate-900/70"
              >
                <td className="px-4 py-3 font-mono text-xs text-emerald-400">{acc.code}</td>
                <td className="px-4 py-3">
                  <p className="font-medium text-white">{acc.name}</p>
                  {acc.description && <p className="text-xs text-slate-500">{acc.description}</p>}
                </td>
                <td className="px-4 py-3">
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                    {acc.type}
                  </span>
                </td>
                <td className="px-4 py-3 text-right font-mono text-white">
                  {formatMoney(acc.cachedBalanceMinor, workspace.baseCurrency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {statement && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
          <div className="flex h-full w-full max-w-2xl flex-col border-l border-slate-800 bg-slate-950 p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-800 pb-4">
              <div>
                <p className="font-mono text-xs text-emerald-400">
                  {statement.account.code} · {statement.account.type}
                </p>
                <h2 className="mt-1 text-lg font-bold text-white">{statement.account.name}</h2>
                <p className="text-xs text-slate-400">
                  Số dư lũy kế:{' '}
                  <span className="font-mono text-white">
                    {formatMoney(statement.computedBalanceMinor, workspace.baseCurrency)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStatement(null)}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
              >
                Đóng
              </button>
            </div>

            <div className="mt-4 flex-1 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-900 uppercase text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Ngày / Bút toán</th>
                    <th className="px-3 py-2">Diễn giải</th>
                    <th className="px-3 py-2 text-right">Biến động</th>
                    <th className="px-3 py-2 text-right">Số dư</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {statement.items.map((item) => (
                    <tr key={item.lineId}>
                      <td className="px-3 py-2.5">
                        <p className="text-slate-300">{item.entryDate}</p>
                        <p className="font-mono text-[11px] text-slate-500">{item.entryNumber}</p>
                      </td>
                      <td className="px-3 py-2.5 text-slate-200">{item.description}</td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono ${
                          BigInt(item.deltaMinor) >= 0n ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {BigInt(item.deltaMinor) >= 0n ? '+' : ''}
                        {formatMoney(item.deltaMinor, workspace.baseCurrency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-white">
                        {formatMoney(item.runningBalanceMinor, workspace.baseCurrency)}
                      </td>
                    </tr>
                  ))}
                  {statement.items.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                        Chưa có phát sinh nào trên tài khoản này.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
