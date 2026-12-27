import Link from 'next/link';

const SWAGGER_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(
  /\/api\/v1\/?$/,
  '/api/docs',
);

const modules = [
  {
    title: 'Double-Entry Ledger',
    desc: 'BIGINT minor-unit accounting, deferred balance triggers, immutable posted entries & reversals.',
  },
  {
    title: 'Idempotency & Locking',
    desc: 'Idempotency-Key deduplication with sorted row-level locks to prevent double-charges and deadlocks.',
  },
  {
    title: 'CSV Reconciliation Engine',
    desc: 'Async BullMQ bank-statement parsing with exact/fuzzy transaction matching workbench.',
  },
  {
    title: 'Real-Time Analytics & Audit',
    desc: 'Cashflow trends, P&L breakdown, Trial Balance, budgets, and workspace-scoped audit trail.',
  },
];

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
      <span className="mb-4 inline-flex w-fit items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
        v1.1.0 · Double-Entry Ledger &amp; Live Analytics
      </span>
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">LedgerFlow</h1>
      <p className="mt-4 max-w-2xl text-base text-slate-400 sm:text-lg">
        Nền tảng sổ cái kế toán kép (Double-Entry Ledger), đối soát sao kê ngân hàng và phân tích
        dòng tiền thời gian thực.
      </p>

      <div className="mt-7 flex flex-wrap gap-3">
        <Link
          href="/login"
          className="rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
        >
          Đăng nhập / Dùng thử Demo
        </Link>
        <a
          href={SWAGGER_URL}
          target="_blank"
          rel="noreferrer"
          className="rounded-lg border border-slate-700 px-5 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
        >
          Xem Swagger API Docs
        </a>
      </div>

      <section className="mt-10 grid gap-4 sm:grid-cols-2">
        {modules.map((item) => (
          <div
            key={item.title}
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 shadow-sm"
          >
            <h2 className="text-base font-semibold text-white">{item.title}</h2>
            <p className="mt-2 text-sm text-slate-400">{item.desc}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
