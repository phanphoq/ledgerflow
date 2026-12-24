# LedgerFlow

> Multi-tenant **Double-Entry FinTech Ledger**, **Bank-Statement Reconciliation**, and **Real-Time Financial Analytics** platform.

![CI](https://github.com/phanphoq/ledgerflow/actions/workflows/ci.yml/badge.svg)
![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue.svg)
![NestJS](https://img.shields.io/badge/NestJS-11-e0234e.svg)
![Next.js](https://img.shields.io/badge/Next.js-15-black.svg)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791.svg)

> **Live Deployment Blueprint:** Ready for 0 VND hosting on **Neon/Supabase** (PostgreSQL 16) + **Upstash** (Redis 7) + **Render** (`render.yaml`) + **Vercel** (`apps/web/vercel.json`). See [docs/deployment.md](docs/deployment.md).

---

## Key Engineering Highlights

- **True Double-Entry Invariants (App + DB):** Every journal entry requires at least 2 lines and strictly satisfies `SUM(DEBIT) == SUM(CREDIT)`, enforced by both Zod validation and a **PostgreSQL `DEFERRABLE INITIALLY DEFERRED` constraint trigger** (`apps/api/prisma/sql/001_ledger_invariants.sql`).
- **Exact Integer Accounting (`BIGINT` minor units):** Monetary amounts never pass through IEEE-754 floating point — supporting VND (`0` decimals) and USD (`2` decimals) passed as integer strings over JSON.
- **Immutable Ledger & Reversals:** Database triggers forbid `UPDATE`/`DELETE` on `POSTED` journal entries and lines (permitting only `POSTED -> REVERSED`). Corrections generate paired reversal entries.
- **Idempotency & Deadlock Prevention:** `Idempotency-Key` deduplication with SHA-256 request hashing (concurrent duplicates wait and replay the winning transaction) plus sorted account row locking (`ORDER BY id ASC FOR UPDATE`).
- **Async Bank-Statement Reconciliation:** BullMQ-backed CSV parser (with `ENABLE_QUEUE=false` fallback for free-tier Redis quotas), SHA-256 row deduplication, exact/fuzzy matcher, 2-column manual workbench, and 1-click bank-fee quick-booking.
- **Multi-Tenant RBAC & Full Dashboard:** JWT + rotated SHA-256 refresh tokens, `OWNER` / `ACCOUNTANT` / `VIEWER` guards, 7 Next.js pages (Recharts cashflow overview, ledger explorer, accounts, reconciliation workbench, budgets, trial balance/CSV exports, audit trail).

---

## Architecture Overview

```mermaid
flowchart LR
  User["Browser (Recruiter / User)"] --> Web["Next.js 15 App Router"]
  Web -->|"REST API + JWT + Idempotency-Key"| API["NestJS 11 API"]
  API -->|"ACID Transactions + Triggers"| PG["PostgreSQL 16"]
  API -->|"Cache + Queue (optional)"| Redis["Redis 7 / BullMQ"]
  API -->|"OpenAPI"| Docs["/api/docs"]
```

Detailed docs: [docs/architecture.md](docs/architecture.md) · [docs/database.md](docs/database.md) · [docs/api-examples.md](docs/api-examples.md) · [docs/adr/](docs/adr/) · [docs/benchmarks.md](docs/benchmarks.md) · [docs/deployment.md](docs/deployment.md).

---

## Quick Start (Local)

### Prerequisites
- Node.js `>= 22`
- pnpm `>= 9` (`npm install -g pnpm@9.15.4`)
- Docker Desktop (for PostgreSQL 16 & Redis 7)

### Setup

```bash
# 1. Configure environment variables
cp .env.example .env

# 2. Install workspace dependencies
pnpm install

# 3. Start PostgreSQL 16 and Redis 7
pnpm db:up

# 4. Generate Prisma client, apply migrations (includes SQL triggers) & seed 6 months of demo data
pnpm db:generate
pnpm db:migrate:deploy
pnpm db:seed

# 5. Build shared package and run API + Web
pnpm dev
```

Local URLs:
- Web app: `http://localhost:3000` (1-click Demo login at `/login`)
- API health: `http://localhost:4000/api/v1/health`
- Swagger UI: `http://localhost:4000/api/docs`

### Sample Reconciliation Data

Starter CSV statements in `data/sample-statements/`:
- `clean-match.csv` — happy-path bank rows aligned with seeded entries.
- `messy-edge-cases.csv` — duplicate rows, date skews (±2 days), unrecorded bank fees, and malformed rows.

---

## Testing & Benchmarks

```bash
pnpm typecheck      # TypeScript checks across shared, api & web
pnpm test           # Unit tests (Vitest + Jest)
pnpm test:int       # PostgreSQL 16 invariant & concurrency integration tests
pnpm data:benchmark # 5,000-row CSV parse + reconciliation matcher benchmark
```

| Metric | Measured Result |
| :--- | :--- |
| Shared unit tests (`packages/shared`) | `4/4` passing (Vitest) |
| API unit tests (`apps/api`) | `5 suites / 13 tests` passing (Jest) |
| PostgreSQL 16 integration suite (`ledger-invariants.int-spec.ts`) | Verified in GitHub Actions CI (`pnpm test:int`) |
| CSV Parse + Validation + Dedupe (`5,000` rows) | `80.4 ms` (Node v26.13.0) |
| Exact / Fuzzy Matcher (`5,000 × 1,000` entries) | `330.3 ms` (`1,000/1,000` matched; `411.2 ms` total) |

---

## Repository Structure

```text
ledgerflow/
├── apps/
│   ├── api/                 # NestJS 11 + Prisma 6 + BullMQ + Swagger + PG integration tests
│   └── web/                 # Next.js 15 + Tailwind CSS + Recharts + 7 dashboard pages + E2E smoke
├── packages/
│   └── shared/              # Shared Zod schemas, error codes, bigint money helpers
├── data/sample-statements/  # Realistic CSV bank statements for demo/testing
├── docs/                    # Architecture, DB, API, ADRs, Benchmarks & Deployment guide
├── infra/postgres/          # PostgreSQL bootstrap extensions (pgcrypto, citext)
├── scripts/                 # Large CSV generator & reconciliation benchmark
├── render.yaml              # Render free-tier API deployment blueprint
└── .github/                 # CI workflow (with PG16 service container), PR & Issue templates
```

---

## Roadmap

- [x] **v0.1.0 Foundation:** Monorepo, Docker Compose, Prisma schema, SQL invariant triggers, seed script, shared money/schema package, CI & ADRs
- [x] **v0.5.0 Core Ledger:** JWT Auth + refresh rotation, multi-tenant RBAC, 1-click Demo Login, Chart of Accounts, Double-Entry Ledger + Reversals, `Idempotency-Key`, sorted row locking, PG16 integration tests
- [x] **v0.8.0 Reconciliation & Analytics:** CSV parser + BullMQ engine (exact/fuzzy matcher), 2-column workbench + quick-book, Recharts overview, Trial Balance, Budgets, CSV exports, Audit trail
- [x] **v1.0.0 Code Complete:** 5,000-row benchmark (`411.2 ms`), Playwright smoke spec, Render + Vercel deployment blueprints & documentation

---

## License

MIT — see [LICENSE](LICENSE).
