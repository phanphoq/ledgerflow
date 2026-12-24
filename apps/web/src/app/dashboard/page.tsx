'use client';

import { AuthUserProfile } from '@ledgerflow/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiRequest, clearTokens, getAccessToken, getRefreshToken } from '@/lib/api-client';

const upcomingModules = [
  { name: 'Chart of Accounts & Ledger', milestone: 'Week 2 (v0.5.0)' },
  { name: 'CSV Reconciliation Workbench', milestone: 'Week 3 (v0.8.0)' },
  { name: 'Cashflow, P&L & Trial Balance', milestone: 'Week 3 (v0.8.0)' },
];

export default function DashboardPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<AuthUserProfile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getAccessToken()) {
      router.replace('/login');
      return;
    }

    apiRequest<AuthUserProfile>('/auth/me')
      .then(setProfile)
      .catch(() => {
        clearTokens();
        setError('Phiên đăng nhập đã hết hạn.');
        router.replace('/login');
      });
  }, [router]);

  async function handleLogout() {
    const refreshToken = getRefreshToken();
    if (refreshToken) {
      await apiRequest('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      }).catch(() => undefined);
    }
    clearTokens();
    router.push('/login');
  }

  if (!profile) {
    return (
      <main className="mx-auto flex min-h-screen max-w-4xl items-center justify-center px-6 text-slate-400">
        {error ?? 'Đang tải thông tin workspace...'}
      </main>
    );
  }

  const activeWorkspace = profile.workspaces[0];

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-emerald-400">
            {activeWorkspace?.name ?? 'LedgerFlow'}
            {activeWorkspace?.isDemo ? ' · Demo Sandbox' : ''}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white">Xin chào, {profile.fullName}</h1>
          <p className="text-sm text-slate-400">
            {profile.email} · Vai trò:{' '}
            <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-emerald-300">
              {activeWorkspace?.role ?? 'VIEWER'}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleLogout()}
          className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200 transition hover:bg-slate-800"
        >
          Đăng xuất
        </button>
      </header>

      <section className="mt-8 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <p className="text-xs text-slate-400">Workspace</p>
          <p className="mt-2 text-lg font-semibold text-white">{activeWorkspace?.name ?? '—'}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <p className="text-xs text-slate-400">Tiền tệ cơ sở</p>
          <p className="mt-2 text-lg font-semibold text-white">
            {activeWorkspace?.baseCurrency ?? 'VND'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <p className="text-xs text-slate-400">Số workspace truy cập</p>
          <p className="mt-2 text-lg font-semibold text-white">{profile.workspaces.length}</p>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-base font-semibold text-white">Các module tiếp theo</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          {upcomingModules.map((mod) => (
            <div
              key={mod.name}
              className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-4"
            >
              <p className="text-sm font-medium text-slate-200">{mod.name}</p>
              <p className="mt-1 text-xs text-slate-500">{mod.milestone}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="mt-8 text-xs text-slate-500">
        <Link href="/" className="hover:text-emerald-400">
          ← Về trang giới thiệu
        </Link>
      </div>
    </main>
  );
}
