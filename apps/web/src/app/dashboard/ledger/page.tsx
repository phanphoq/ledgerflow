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

interface DraftLine {
  accountId: string;
  direction: 'DEBIT' | 'CREDIT';
  amountMinor: string;
  memo: string;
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
  const [postImmediately, setPostImmediately] = useState(true);
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);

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
    setDraftLines((prev) => {
      if (prev.length >= 2) return prev;
      if (accRes.length < 2) return prev;
      return [
        { accountId: accRes[0].id, direction: 'DEBIT', amountMinor: '1000000', memo: '' },
        { accountId: accRes[1].id, direction: 'CREDIT', amountMinor: '1000000', memo: '' },
      ];
    });
  }, [workspace, search, statusFilter]);

  useEffect(() => {
    void loadData().catch((err) => setError(err instanceof Error ? err.message : 'Lỗi tải sổ cái'));
  }, [loadData]);

  function updateLine(index: number, patch: Partial<DraftLine>) {
    setDraftLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  function addLine() {
    if (!accounts[0]) return;
    setDraftLines((prev) => [
      ...prev,
      { accountId: accounts[0].id, direction: 'CREDIT', amountMinor: '', memo: '' },
    ]);
  }

  function removeLine(index: number) {
    setDraftLines((prev) => (prev.length <= 2 ? prev : prev.filter((_, i) => i !== index)));
  }

  const lineSums = draftLines.reduce(
    (acc, line) => {
      if (!/^[1-9]\d*$/.test(line.amountMinor.trim())) {
        return { ...acc, allValid: false };
      }
      const amt = BigInt(line.amountMinor.trim());
      if (line.direction === 'DEBIT') acc.debit += amt;
      else acc.credit += amt;
      return acc;
    },
    { debit: 0n, credit: 0n, allValid: draftLines.length >= 2 },
  );
  const diffMinor = lineSums.debit - lineSums.credit;
  const isBalanced = lineSums.allValid && lineSums.debit > 0n && diffMinor === 0n;

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!workspace || !isBalanced) return;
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
            postImmediately,
            lines: draftLines.map((l) => ({
              accountId: l.accountId,
              direction: l.direction,
              amountMinor: l.amountMinor.trim(),
              memo: l.memo.trim() || undefined,
            })),
          }),
        },
      );
      setNotice(
        postImmediately
          ? `Đã ghi sổ bút toán ${created.entryNumber} (${created.lines.length} dòng cân bằng).`
          : `Đã lưu bản nháp ${created.entryNumber}.`,
      );
      setShowModal(false);
      setDescription('');
      setReferenceCode('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo bút toán');
    }
  }

  async function handlePostDraft(entry: JournalEntryItem) {
    if (!workspace) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/workspaces/${workspace.id}/journal-entries/${entry.id}/post`, {
        method: 'POST',
      });
      setNotice(`Đã ghi sổ bản nháp ${entry.entryNumber}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể ghi sổ bản nháp');
    }
  }

  async function handleDeleteDraft(entry: JournalEntryItem) {
    if (!workspace) return;
    if (!window.confirm(`Xóa bản nháp ${entry.entryNumber}?`)) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/workspaces/${workspace.id}/journal-entries/${entry.id}`, {
        method: 'DELETE',
      });
      setNotice(`Đã xóa bản nháp ${entry.entryNumber}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa bản nháp');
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
      subtitle="Hỗ trợ bút toán nhiều dòng (split entry), lưu nháp (DRAFT), ghi sổ bất biến & Reversal Entry."
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm mô tả, số bút toán, ref..."
            className="w-64 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none sm:w-72"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="POSTED">POSTED</option>
            <option value="DRAFT">DRAFT</option>
            <option value="REVERSED">REVERSED</option>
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
                {entry.status === 'DRAFT' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handlePostDraft(entry)}
                      className="rounded-md border border-emerald-500/40 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-500/10"
                    >
                      Ghi sổ
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteDraft(entry)}
                      className="rounded-md border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/10"
                    >
                      Xóa nháp
                    </button>
                  </>
                )}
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
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl"
          >
            <h2 className="text-lg font-bold text-white">Tạo bút toán kép (Multi-line)</h2>
            <p className="mt-1 text-xs text-slate-400">
              Hỗ trợ tách nhiều dòng hạch toán và tự gắn{' '}
              <code className="text-emerald-300">Idempotency-Key</code>.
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
                  placeholder="Ví dụ: Thu hóa đơn có kèm thuế GTGT"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                />
              </label>

              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase text-slate-400">
                    Các dòng hạch toán ({draftLines.length})
                  </span>
                  <button
                    type="button"
                    onClick={addLine}
                    className="rounded border border-slate-700 px-2.5 py-1 text-xs text-emerald-300 hover:bg-slate-800"
                  >
                    + Thêm dòng
                  </button>
                </div>

                {draftLines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <select
                      value={line.accountId}
                      onChange={(e) => updateLine(idx, { accountId: e.target.value })}
                      className="col-span-5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} — {a.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={line.direction}
                      onChange={(e) =>
                        updateLine(idx, { direction: e.target.value as 'DEBIT' | 'CREDIT' })
                      }
                      className="col-span-2 rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
                    >
                      <option value="DEBIT">DEBIT</option>
                      <option value="CREDIT">CREDIT</option>
                    </select>
                    <input
                      required
                      pattern="^[1-9][0-9]*$"
                      placeholder="Số tiền"
                      value={line.amountMinor}
                      onChange={(e) => updateLine(idx, { amountMinor: e.target.value })}
                      className="col-span-4 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={draftLines.length <= 2}
                      onClick={() => removeLine(idx)}
                      className="col-span-1 rounded py-2 text-center text-xs text-slate-400 hover:text-rose-400 disabled:opacity-30"
                      title="Xóa dòng"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>

              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs ${
                  isBalanced
                    ? 'bg-emerald-500/10 text-emerald-300'
                    : 'bg-rose-500/10 text-rose-300'
                }`}
              >
                <span>
                  DEBIT: {formatMoney(lineSums.debit, workspace.baseCurrency)} · CREDIT:{' '}
                  {formatMoney(lineSums.credit, workspace.baseCurrency)}
                </span>
                <span className="font-semibold">
                  {isBalanced
                    ? '✓ Cân bằng (chênh lệch = 0)'
                    : `Chênh lệch: ${formatMoney(diffMinor, workspace.baseCurrency)}`}
                </span>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={postImmediately}
                  onChange={(e) => setPostImmediately(e.target.checked)}
                />
                <span>Ghi sổ ngay (bỏ chọn để lưu ở trạng thái DRAFT)</span>
              </label>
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
                disabled={!isBalanced}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {postImmediately ? 'Ghi sổ ngay' : 'Lưu bản nháp'}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}
