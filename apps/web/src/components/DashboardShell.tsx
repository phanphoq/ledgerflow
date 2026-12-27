'use client';

import { AuthUserProfile, WorkspaceSummary } from '@ledgerflow/shared';
import {
  BarChart3,
  BookOpen,
  FileSpreadsheet,
  GitCompareArrows,
  Landmark,
  LogOut,
  Settings,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { apiRequest, clearTokens, getRefreshToken } from '@/lib/api-client';

const navItems = [
  { href: '/dashboard', label: 'Tổng quan', icon: BarChart3 },
  { href: '/dashboard/ledger', label: 'Sổ cái', icon: BookOpen },
  { href: '/dashboard/accounts', label: 'Tài khoản', icon: Landmark },
  { href: '/dashboard/reconcile', label: 'Đối soát CSV', icon: GitCompareArrows },
  { href: '/dashboard/budgets', label: 'Ngân sách', icon: Wallet },
  { href: '/dashboard/reports', label: 'Báo cáo & Xuất', icon: FileSpreadsheet },
  { href: '/dashboard/audit', label: 'Audit Trail', icon: ShieldCheck },
  { href: '/dashboard/settings', label: 'Cài đặt', icon: Settings },
];

export function DashboardShell({
  profile,
  workspace,
  title,
  subtitle,
  children,
}: {
  profile: AuthUserProfile;
  workspace: WorkspaceSummary;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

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

  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-100">
      <aside className="hidden w-64 flex-col border-r border-slate-800/80 bg-slate-900/60 p-4 md:flex">
        <Link href="/dashboard" className="mb-6 flex items-center gap-2 px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-sm font-bold text-slate-950">
            LF
          </div>
          <div>
            <p className="text-sm font-bold leading-none text-white">LedgerFlow</p>
            <p className="mt-1 text-[11px] text-slate-400">
              {workspace.name}
              {workspace.isDemo ? ' · Demo' : ''}
            </p>
          </div>
        </Link>

        <nav className="flex-1 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/dashboard'
                ? pathname === '/dashboard'
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition ${
                  active
                    ? 'bg-emerald-500/15 font-medium text-emerald-300'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-4 border-t border-slate-800 pt-4">
          <p className="truncate px-2 text-xs font-medium text-slate-200">{profile.fullName}</p>
          <p className="truncate px-2 text-[11px] text-slate-500">
            {profile.email} · {workspace.role}
          </p>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="mt-3 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 overflow-x-auto">
        <header className="border-b border-slate-800/80 bg-slate-950/80 px-6 py-5 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-white">{title}</h1>
              {subtitle && <p className="mt-0.5 text-sm text-slate-400">{subtitle}</p>}
            </div>
            <div className="flex flex-wrap gap-2 md:hidden">
              {navItems.slice(0, 4).map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-md border border-slate-800 px-2 py-1 text-xs text-slate-300"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-6 py-6">{children}</main>
      </div>
    </div>
  );
}
