import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'LedgerFlow — Double-Entry FinTech Ledger & Analytics',
  description:
    'Multi-tenant double-entry accounting ledger, bank statement reconciliation, and real-time financial analytics.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">{children}</body>
    </html>
  );
}
