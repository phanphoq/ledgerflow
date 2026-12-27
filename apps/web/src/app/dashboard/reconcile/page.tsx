'use client';

import { ChangeEvent, useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest, downloadAuthenticatedCsv } from '@/lib/api-client';
import { formatMoney } from '@/lib/format';
import { useWorkspaceSession } from '@/lib/use-session';

interface StatementSummary {
  id: string;
  fileName: string;
  status: string;
  totalRows: number;
  parsedRows: number;
  skippedRows: number;
  matchedRows: number;
  processingMs: number | null;
}

interface StatementLine {
  id: string;
  rowNumber: number;
  transactionDate: string;
  description: string;
  referenceCode: string | null;
  amountMinor: string;
  status: 'UNMATCHED' | 'SUGGESTED' | 'MATCHED' | 'IGNORED';
  match: {
    matchType: string;
    confidence: number;
    entry: { id: string; entryNumber: string; entryDate: string; description: string };
  } | null;
}

interface AccountItem {
  id: string;
  code: string;
  name: string;
  type: string;
}

export default function ReconcilePage() {
  const { profile, workspace, loading } = useWorkspaceSession();
  const [statements, setStatements] = useState<StatementSummary[]>([]);
  const [selected, setSelected] = useState<(StatementSummary & { lines: StatementLine[] }) | null>(
    null,
  );
  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const loadStatements = useCallback(async () => {
    if (!workspace) return;
    const [list, accs] = await Promise.all([
      apiRequest<StatementSummary[]>(`/workspaces/${workspace.id}/reconciliation/statements`),
      apiRequest<AccountItem[]>(`/workspaces/${workspace.id}/accounts`),
    ]);
    setStatements(list);
    setAccounts(accs);
    if (list[0]) {
      const detail = await apiRequest<StatementSummary & { lines: StatementLine[] }>(
        `/workspaces/${workspace.id}/reconciliation/statements/${list[0].id}`,
      );
      setSelected(detail);
    }
  }, [workspace]);

  useEffect(() => {
    void loadStatements();
  }, [loadStatements]);

  async function handleUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !workspace) return;
    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const detail = await apiRequest<StatementSummary & { lines: StatementLine[] }>(
        `/workspaces/${workspace.id}/reconciliation/statements`,
        { method: 'POST', body: formData },
      );
      setSelected(detail);
      await loadStatements();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload CSV thất bại');
    } finally {
      setUploading(false);
    }
  }

  async function confirmMatch(line: StatementLine) {
    if (!workspace || !line.match || !selected) return;
    await apiRequest(`/workspaces/${workspace.id}/reconciliation/lines/${line.id}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ entryId: line.match.entry.id }),
    });
    const detail = await apiRequest<StatementSummary & { lines: StatementLine[] }>(
      `/workspaces/${workspace.id}/reconciliation/statements/${selected.id}`,
    );
    setSelected(detail);
  }

  async function ignoreLine(line: StatementLine) {
    if (!workspace || !selected) return;
    await apiRequest(`/workspaces/${workspace.id}/reconciliation/lines/${line.id}/ignore`, {
      method: 'POST',
    });
    const detail = await apiRequest<StatementSummary & { lines: StatementLine[] }>(
      `/workspaces/${workspace.id}/reconciliation/statements/${selected.id}`,
    );
    setSelected(detail);
  }

  async function quickBookFee(line: StatementLine) {
    if (!workspace || !selected) return;
    const bankAcc = accounts.find((a) => a.code === '1120') ?? accounts.find((a) => a.type === 'ASSET');
    const feeAcc =
      accounts.find((a) => a.code === '5150') ?? accounts.find((a) => a.type === 'EXPENSE');
    if (!bankAcc || !feeAcc) return;

    await apiRequest(`/workspaces/${workspace.id}/reconciliation/lines/${line.id}/quick-book`, {
      method: 'POST',
      body: JSON.stringify({ bankAccountId: bankAcc.id, offsetAccountId: feeAcc.id }),
    });
    const detail = await apiRequest<StatementSummary & { lines: StatementLine[] }>(
      `/workspaces/${workspace.id}/reconciliation/statements/${selected.id}`,
    );
    setSelected(detail);
  }

  if (loading || !profile || !workspace) return null;

  return (
    <DashboardShell
      profile={profile}
      workspace={workspace}
      title="Đối soát sao kê CSV (Reconciliation Workbench)"
      subtitle="Upload file sao kê ngân hàng để tự động ghép EXACT / FUZZY và xử lý phí chưa ghi sổ."
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div>
          <p className="text-sm font-medium text-white">Tải lên sao kê ngân hàng (.csv)</p>
          <p className="text-xs text-slate-400">
            Cột bắt buộc: <code>transaction_date,description,amount_minor</code> (tùy chọn:{' '}
            <code>reference_code,currency</code>).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              void downloadAuthenticatedCsv(
                `/workspaces/${workspace.id}/reconciliation/sample.csv`,
                'ledgerflow-sample-statement.csv',
              )
            }
            className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800"
          >
            Tải CSV mẫu
          </button>
          <label className="cursor-pointer rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400">
            {uploading ? 'Đang xử lý...' : 'Chọn file CSV'}
            <input type="file" accept=".csv" onChange={(e) => void handleUpload(e)} className="hidden" />
          </label>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-300">
          {error}
        </div>
      )}

      {statements.length > 0 && (
        <div className="mb-5 flex flex-wrap gap-2">
          {statements.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() =>
                void apiRequest<StatementSummary & { lines: StatementLine[] }>(
                  `/workspaces/${workspace.id}/reconciliation/statements/${st.id}`,
                ).then(setSelected)
              }
              className={`rounded-lg border px-3 py-1.5 text-xs ${
                selected?.id === st.id
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-slate-900 text-slate-300'
              }`}
            >
              {st.fileName} · {st.matchedRows}/{st.parsedRows} matched
            </button>
          ))}
        </div>
      )}

      {selected ? (
        <div className="overflow-hidden rounded-xl border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Dòng sao kê ngân hàng</th>
                <th className="px-4 py-3">Gợi ý / Khớp sổ cái</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-950/60">
              {selected.lines.map((line) => (
                <tr key={line.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-white">{line.description}</p>
                    <p className="mt-0.5 text-slate-400">
                      {line.transactionDate} ·{' '}
                      <span className="font-mono text-emerald-300">
                        {formatMoney(line.amountMinor, workspace.baseCurrency)}
                      </span>
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    {line.match ? (
                      <div>
                        <p className="font-mono text-sky-300">
                          {line.match.entry.entryNumber} ({line.match.matchType}{' '}
                          {line.match.confidence}%)
                        </p>
                        <p className="text-slate-400">{line.match.entry.description}</p>
                      </div>
                    ) : (
                      <span className="text-slate-500">Không tìm thấy bút toán khớp</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 font-medium ${
                        line.status === 'MATCHED'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : line.status === 'SUGGESTED'
                            ? 'bg-amber-500/15 text-amber-300'
                            : line.status === 'IGNORED'
                              ? 'bg-slate-700 text-slate-400'
                              : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {line.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      {line.status === 'SUGGESTED' && line.match && (
                        <button
                          type="button"
                          onClick={() => void confirmMatch(line)}
                          className="rounded bg-emerald-500/20 px-2 py-1 text-emerald-300 hover:bg-emerald-500/30"
                        >
                          Xác nhận
                        </button>
                      )}
                      {line.status === 'UNMATCHED' && (
                        <button
                          type="button"
                          onClick={() => void quickBookFee(line)}
                          className="rounded bg-sky-500/20 px-2 py-1 text-sky-300 hover:bg-sky-500/30"
                        >
                          Ghi phí nhanh
                        </button>
                      )}
                      {(line.status === 'UNMATCHED' || line.status === 'SUGGESTED') && (
                        <button
                          type="button"
                          onClick={() => void ignoreLine(line)}
                          className="rounded border border-slate-700 px-2 py-1 text-slate-400 hover:text-white"
                        >
                          Bỏ qua
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-400">
          Hãy tải lên file mẫu <code>data/sample-statements/clean-match.csv</code> hoặc{' '}
          <code>messy-edge-cases.csv</code> để bắt đầu đối soát.
        </p>
      )}
    </DashboardShell>
  );
}
