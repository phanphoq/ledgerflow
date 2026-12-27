'use client';

import { AuthTokenResponse } from '@ledgerflow/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { apiRequest, saveTokens } from '@/lib/api-client';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [slowHint, setSlowHint] = useState(false);

  const demoEnabled = process.env.NEXT_PUBLIC_DEMO_ENABLED !== 'false';

  async function runAuth(path: string, body?: object) {
    setError(null);
    setLoading(true);
    setSlowHint(false);
    const timer = window.setTimeout(() => setSlowHint(true), 2500);

    try {
      const data = await apiRequest<AuthTokenResponse>(path, {
        method: 'POST',
        body: body ? JSON.stringify(body) : undefined,
      });
      saveTokens(data);
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kết nối máy chủ API.');
    } finally {
      window.clearTimeout(timer);
      setLoading(false);
      setSlowHint(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (mode === 'login') {
      void runAuth('/auth/login', { email, password });
    } else {
      void runAuth('/auth/register', {
        email,
        password,
        fullName,
        workspaceName: workspaceName.trim() || undefined,
        baseCurrency: 'VND',
      });
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <Link href="/" className="mb-6 text-sm text-emerald-400 hover:underline">
        ← Quay lại trang chủ
      </Link>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-xl">
        <h1 className="text-2xl font-bold text-white">
          {mode === 'login' ? 'Đăng nhập LedgerFlow' : 'Tạo workspace mới'}
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Hệ thống sổ cái kế toán kép đa tổ chức (multi-tenant RBAC).
        </p>

        {demoEnabled && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void runAuth('/auth/demo')}
            className="mt-5 w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
          >
            {loading ? 'Đang đăng nhập...' : 'Thử tài khoản Demo (1-click)'}
          </button>
        )}

        <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
          <div className="h-px flex-1 bg-slate-800" />
          <span>hoặc dùng email</span>
          <div className="h-px flex-1 bg-slate-800" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Họ và tên</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  placeholder="Nguyen Van A"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Tên workspace (tùy chọn)
                </label>
                <input
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  placeholder="My FinTech Studio"
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Email</label>
            <input
              required
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              placeholder="ban@company.com"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Mật khẩu</label>
            <input
              required
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={mode === 'register' ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              placeholder="Tối thiểu 8 ký tự khi đăng ký"
            />
          </div>

          {error && (
            <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </p>
          )}

          {slowHint && (
            <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              API miễn phí có thể cần vài chục giây để khởi động lại lần đầu...
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-60"
          >
            {mode === 'login' ? 'Đăng nhập' : 'Đăng ký & tạo workspace'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setMode(mode === 'login' ? 'register' : 'login');
          }}
          className="mt-4 w-full text-center text-xs text-slate-400 hover:text-emerald-400"
        >
          {mode === 'login' ? 'Chưa có tài khoản? Đăng ký ngay' : 'Đã có tài khoản? Đăng nhập'}
        </button>
      </div>
    </main>
  );
}
