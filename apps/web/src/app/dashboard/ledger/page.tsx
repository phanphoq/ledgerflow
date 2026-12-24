'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest, newIdempotencyKey } from '@/lib/api-client';
import { formatMoney } from '@/lib/format';
import { useWorkspaceSession } from '@/lib/use-session';

interface AccountItem {
  id: string;
  code: string;
  name: string;
  type: string;
}

interface JournalEntryItem {
  id: string;
  entryNumber: string;
  entryDate: string;
  description: string;
  referenceCode: string | null;
  status: string;
  lines: Array<{
    id: string;
    accountCode: string;
    accountName: string;
    direction: 'DEBIT' | 'CREDIT';
    amountMinor: string;
  }>;
}

export default function LedgerPage() {
  const { profile, workspace, loading } = useWorkspaceSession();
  const [entries, setEntries] = useState<JournalEntryItem[]>([]);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [entryDate, setEntryDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [referenceCode, setReferenceCode] = useState('');
  const [debitAccountId, setDebitAccountId] = useState('');
  const [creditAccountId, setCreditAccountId] = useState('');
  const [amount, setAmount] = useState('1000000');

  const loadData = useCallback(async () => {
    if (!workspace) return;
    const qs = new URLSearchParams();
    if (search.trim()) qs.set('search', search.trim());
    if (statusFilter) qs.set('status', statusFilter);

    const [entryRes, accRes] = await Promise.all([
      apiRequest<{ items: JournalEntryItem[] }>(
        `/workspaces/${workspace.id}/journal-entries?${qs.toString()}`,
      ),
      apiRequest<AccountItem[]>(`/workspaces/${workspace.id}/accounts`),
    ]);
    setEntries(entryRes.items);
    setAccounts(accRes);
    if (!debitAccountId && accRes[0]) setDebitAccountId(accRes[0].id);
    if (!creditAccountId && accRes[1]) setCreditAccountId(accRes[1].id);
  }, [workspace, search, statusFilter, debitAccountId, creditAccountId]);

  useEffect(() => {
    void loadData().catch((err) => setError(err instanceof Error ? err.message : 'Lỗi tải sổ cái'));
  }, [loadData]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!workspace) return;
    setError(null);
    setNotice(null);

    try {
      const created = await apiRequest<JournalEntryItem>(
        `/workspaces/${workspace.id}/journal-entries`,
        {
          method: 'POST',
          idempotencyKey: newIdempotencyKey(),
          body: JSON.stringify({
            entryDate,
            description,
            referenceCode: referenceCode.trim() || undefined,
            postImmediately: true,
            lines: [
              { accountId: debitAccountId, direction: 'DEBIT', amountMinor: amount },
              { accountId: creditAccountId, direction: 'CREDIT', amountMinor: amount },
            ],
          }),
        },
      );
      setNotice(`Đã ghi sổ bút toán ${created.entryNumber} (cân bằng DEBIT = CREDIT).`);
      setShowModal(false);
      setDescription('');
      setReferenceCode('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo bút toán');
    }
  }

  async function handleReverse(entry: JournalEntryItem) {
    if (!workspace) return;
    const reason = window.prompt(`Lý do đảo bút toán ${entry.entryNumber}:`);
    if (!reason || reason.trim().length < 3) return;
    setError(null);
    setNotice(null);

    try {
      const rev = await apiRequest<JournalEntryItem>(
        `/workspaces/${workspace.id}/journal-entries/${entry.id}/reverse`,
        {
          method: 'POST',
          idempotencyKey: newIdempotencyKey(),
          body: JSON.stringify({ reason: reason.trim() }),
        },
      );
      setNotice(`Đã tạo bút toán đảo ${rev.entryNumber} cho ${entry.entryNumber}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đảo bút toán');
    }
  }

  if (loading || !profile || !workspace) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
        Đang tải...
      </main>
    );
  }

  return (
    <DashboardShell
      profile={profile}
      workspace={workspace}
      title="Sổ cái kế toán kép (Journal Ledger)"
      subtitle="Bút toán POSTED là bất biến — sửa sai bắt buộc tạo Reversal Entry."
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm mô tả, số bút toán, ref..."
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="POSTED">POSTED</option>
            <option value="REVERSED">REVERSED</option>
            <option value="DRAFT">DRAFT</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
        >
          + Tạo bút toán mới
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-300">
          {notice}
        </div>
      )}

      <div className="space-y-3">
        {entries.map((entry) => (
          <div key={entry.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-xs text-emerald-400">{entry.entryNumber}</span>
                <span className="mx-2 text-slate-600">·</span>
                <span className="text-xs text-slate-400">{entry.entryDate}</span>
                {entry.referenceCode && (
                  <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
                    {entry.referenceCode}
                  </span>
                )}
                <p className="mt-1 text-sm font-medium text-white">{entry.description}</p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    entry.status === 'POSTED'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : entry.status === 'REVERSED'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {entry.status}
                </span>
                {entry.status === 'POSTED' && (
                  <button
                    type="button"
                    onClick={() => void handleReverse(entry)}
                    className="rounded-md border border-amber-500/40 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-500/10"
                  >
                    Đảo bút toán
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3 grid gap-1 border-t border-slate-800/80 pt-3 text-xs">
              {entry.lines.map((line) => (
                <div key={line.id} className="flex items-center justify-between">
                  <span className="text-slate-300">
                    <span className="font-mono text-slate-500">{line.accountCode}</span>{' '}
                    {line.accountName}
                  </span>
                  <span
                    className={
                      line.direction === 'DEBIT'
                        ? 'font-mono text-emerald-300'
                        : 'font-mono text-sky-300'
                    }
                  >
                    {line.direction} {formatMoney(line.amountMinor, workspace.baseCurrency)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
        {entries.length === 0 && (
          <p className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
            Chưa có bút toán nào khớp bộ lọc.
          </p>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl"
          >
            <h2 className="text-lg font-bold text-white">Ghi sổ bút toán cân bằng</h2>
            <p className="mt-1 text-xs text-slate-400">
              Client tự gắn header <code className="text-emerald-300">Idempotency-Key</code> để
              chống ghi trùng.
            </p>

            <div className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs text-slate-400">Ngày hạch toán</span>
                  <input
                    required
                    type="date"
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-slate-400">Mã tham chiếu (tùy chọn)</span>
                  <input
                    value={referenceCode}
                    onChange={(e) => setReferenceCode(e.target.value)}
                    placeholder="INV-2026-01"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs text-slate-400">Diễn giải</span>
                <input
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ví dụ: Thu doanh thu gói SaaS"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                />
              </label>

              <label className="block">
                <span className="text-xs text-emerald-300">Tài khoản Nợ (DEBIT)</span>
                <select
                  value={debitAccountId}
                  onChange={(e) => setDebitAccountId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} — {a.name} ({a.type})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs text-sky-300">Tài khoản Có (CREDIT)</span>
                <select
                  value={creditAccountId}
                  onChange={(e) => setCreditAccountId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} — {a.name} ({a.type})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs text-slate-400">
                  Số tiền nguyên ({workspace.baseCurrency} minor units)
                </span>
                <input
                  required
                  pattern="^[1-9][0-9]*$"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
                />
              </label>

              <p className="rounded-md bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
                Chênh lệch DEBIT − CREDIT = 0 (Hợp lệ để ghi sổ)
              </p>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Ghi sổ ngay
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
