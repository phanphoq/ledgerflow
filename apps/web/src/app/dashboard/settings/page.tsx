'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api-client';
import { useWorkspaceSession } from '@/lib/use-session';

interface WorkspaceDetail {
  id: string;
  name: string;
  slug: string;
  baseCurrency: string;
  isDemo: boolean;
  members: Array<{
    id: string;
    email: string;
    fullName: string;
    role: 'OWNER' | 'ACCOUNTANT' | 'VIEWER';
    joinedAt: string;
  }>;
}

export default function SettingsPage() {
  const { profile, workspace, loading } = useWorkspaceSession();
  const [detail, setDetail] = useState<WorkspaceDetail | null>(null);
  const [wsName, setWsName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'ACCOUNTANT' | 'VIEWER' | 'OWNER'>('ACCOUNTANT');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!workspace) return;
    const data = await apiRequest<WorkspaceDetail>(`/workspaces/${workspace.id}`);
    setDetail(data);
    setWsName(data.name);
  }, [workspace]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRename(e: FormEvent) {
    e.preventDefault();
    if (!workspace) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/workspaces/${workspace.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: wsName }),
      });
      setNotice('Đã cập nhật tên workspace.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đổi tên workspace');
    }
  }

  async function handleInvite(e: FormEvent) {
    e.preventDefault();
    if (!workspace) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/workspaces/${workspace.id}/members`, {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
      });
      setInviteEmail('');
      setNotice('Đã thêm thành viên vào workspace.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thêm thành viên');
    }
  }

  if (loading || !profile || !workspace) return null;

  return (
    <DashboardShell
      profile={profile}
      workspace={workspace}
      title="Cài đặt Workspace & Phân quyền RBAC"
      subtitle="Quản lý thông tin tổ chức và thành viên (OWNER / ACCOUNTANT / VIEWER)."
    >
      {detail?.isDemo && (
        <div className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          Đây là <strong>Demo Sandbox</strong> dùng chung. Các thao tác đổi tên workspace hoặc chỉnh
          sửa thành viên được khóa ở tầng API (<code>DEMO_ACTION_FORBIDDEN</code>).
        </div>
      )}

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

      <div className="grid gap-6 md:grid-cols-2">
        <form
          onSubmit={handleRename}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-5"
        >
          <h2 className="text-sm font-semibold text-white">Thông tin workspace</h2>
          <p className="mt-1 font-mono text-xs text-slate-500">
            slug: {detail?.slug} · currency: {detail?.baseCurrency}
          </p>
          <label className="mt-4 block text-xs text-slate-400">
            Tên hiển thị
            <input
              required
              disabled={detail?.isDemo}
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-50"
            />
          </label>
          <button
            type="submit"
            disabled={detail?.isDemo}
            className="mt-4 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
          >
            Lưu thay đổi
          </button>
        </form>

        <form
          onSubmit={handleInvite}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-5"
        >
          <h2 className="text-sm font-semibold text-white">Thêm thành viên (tài khoản đã đăng ký)</h2>
          <div className="mt-4 space-y-3">
            <input
              required
              type="email"
              disabled={detail?.isDemo}
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="colleague@company.com"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-50"
            />
            <select
              disabled={detail?.isDemo}
              value={inviteRole}
              onChange={(e) =>
                setInviteRole(e.target.value as 'ACCOUNTANT' | 'VIEWER' | 'OWNER')
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-50"
            >
              <option value="VIEWER">VIEWER (chỉ xem)</option>
              <option value="ACCOUNTANT">ACCOUNTANT (hạch toán &amp; đối soát)</option>
              <option value="OWNER">OWNER (toàn quyền)</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={detail?.isDemo}
            className="mt-4 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
          >
            + Thêm thành viên
          </button>
        </form>
      </div>

      <div className="mt-6 overflow-hidden rounded-xl border border-slate-800">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-900 uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Thành viên</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Vai trò</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 bg-slate-950/60">
            {detail?.members.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3 font-medium text-white">{m.fullName}</td>
                <td className="px-4 py-3 text-slate-300">{m.email}</td>
                <td className="px-4 py-3">
                  <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-emerald-300">
                    {m.role}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </DashboardShell>
  );
}
