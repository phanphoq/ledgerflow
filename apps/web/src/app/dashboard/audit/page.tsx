'use client';

import { useEffect, useState } from 'react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest } from '@/lib/api-client';
import { useWorkspaceSession } from '@/lib/use-session';

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actor: string;
  metadata: unknown;
  createdAt: string;
}

export default function AuditPage() {
  const { profile, workspace, loading } = useWorkspaceSession();
  const [items, setItems] = useState<AuditRow[]>([]);

  useEffect(() => {
    if (!workspace) return;
    apiRequest<{ items: AuditRow[] }>(`/workspaces/${workspace.id}/audit-logs`).then((res) =>
      setItems(res.items),
    );
  }, [workspace]);

  if (loading || !profile || !workspace) return null;

  return (
    <DashboardShell
      profile={profile}
      workspace={workspace}
      title="Nhật ký kiểm toán (Audit Trail)"
      subtitle="Theo dõi mọi thao tác tài chính và thay đổi cấu hình trong workspace."
    >
      <div className="overflow-hidden rounded-xl border border-slate-800">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-900 uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Thời gian</th>
              <th className="px-4 py-3">Hành động</th>
              <th className="px-4 py-3">Người thực hiện</th>
              <th className="px-4 py-3">Đối tượng</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 bg-slate-950/60">
            {items.map((row) => (
              <tr key={row.id}>
                <td className="px-4 py-3 font-mono text-slate-400">
                  {new Date(row.createdAt).toLocaleString('vi-VN')}
                </td>
                <td className="px-4 py-3 font-mono text-emerald-300">{row.action}</td>
                <td className="px-4 py-3 text-slate-200">{row.actor}</td>
                <td className="px-4 py-3 font-mono text-slate-500">
                  {row.entityType}:{row.entityId.slice(0, 8)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </DashboardShell>
  );
}
