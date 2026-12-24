# LedgerFlow

> Multi-tenant **Double-Entry FinTech Ledger**, **Bank-Statement Reconciliation**, and **Real-Time Financial Analytics** platform.

![CI](https://github.com/phanphoq/ledgerflow/actions/workflows/ci.yml/badge.svg)
![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue.svg)
![NestJS](https://img.shields.io/badge/NestJS-11-e0234e.svg)
![Next.js](https://img.shields.io/badge/Next.js-15-black.svg)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791.svg)

<!--
  Week 4 TODO: Replace with live deployment links and screenshots in docs/assets/
  - Live Demo: https://ledgerflow-demo.vercel.app
  - Swagger Docs: https://ledgerflow-api.onrender.com/api/docs
  - Demo Account: 1-click "Try Demo Account" button on login page (Render free tier may take ~30-50s to wake up)
-->

---

## Key Engineering Highlights

- **True Double-Entry Invariants (App + DB):** Every journal entry requires at least 2 lines and strictly satisfies `SUM(DEBIT) == SUM(CREDIT)`, verified in both Zod/service logic and a **PostgreSQL `DEFERRABLE INITIALLY DEFERRED` constraint trigger** (`apps/api/prisma/sql/001_ledger_invariants.sql`).
- **Exact Integer Accounting (`BIGINT` minor units):** Monetary amounts never pass through IEEE-754 floating point — eliminating rounding drift across VND (`0` decimals) and USD (`2` decimals).
- **Immutable Ledger & Reversals:** Database triggers forbid `UPDATE`/`DELETE` on `POSTED` journal entries and lines (allowing only the `POSTED -> REVERSED` status transition). Corrections create paired reversal entries.
- **Idempotency & Deadlock Prevention:** Designed around `Idempotency-Key` deduplication and sorted account row locking (`ORDER BY id ASC FOR UPDATE`) to safely handle network retries and concurrent transfers.
- **Async Bank-Statement Reconciliation:** BullMQ-backed CSV parser + exact/fuzzy transaction matching engine with row-level deduplication (`dedupe_hash`) and manual resolution workbench.
- **Multi-Tenant RBAC & Audit Trail:** Workspace-scoped queries (`OWNER`, `ACCOUNTANT`, `VIEWER`) and immutable `audit_logs` records for financial actions.

---

## Architecture Overview

```mermaid
flowchart LR
  User["Browser (Recruiter / User)"] --> Web["Next.js 15 App Router"]
  Web -->|"REST API + Idempotency-Key"| API["NestJS 11 API"]
  API -->|"ACID Transactions + Triggers"| PG["PostgreSQL 16"]
  API -->|"Cache + Rate Limit + Queue"| Redis["Redis 7 / BullMQ"]
  API -->|"OpenAPI"| Docs["/api/docs"]
```

Detailed diagrams and trade-offs: [docs/architecture.md](docs/architecture.md) · [docs/database.md](docs/database.md) · [docs/adr/](docs/adr/).

---

## Quick Start (Local)

### Prerequisites
- Node.js `>= 22`
- pnpm `>= 9` (`corepack enable && corepack prepare pnpm@9.15.4 --activate`)
- Docker Desktop (for PostgreSQL 16 & Redis 7)

### Setup

```bash
# 1. Configure environment variables
cp .env.example .env

# 2. Install workspace dependencies
pnpm install

# 3. Start PostgreSQL 16 and Redis 7
pnpm db:up

# 4. Generate Prisma client, create initial migration & apply SQL triggers
pnpm db:generate
pnpm --filter @ledgerflow/api prisma migrate dev --name init
pnpm --filter @ledgerflow/api prisma migrate dev --create-only --name ledger_invariants
# Copy contents of apps/api/prisma/sql/001_ledger_invariants.sql into the new migration.sql, then:
pnpm db:migrate:deploy

# 5. Seed 6 months of demo data (Acme Studio Demo)
pnpm db:seed

# 6. Build shared package and run API + Web
pnpm dev
```

Endpoints after startup:
- Web app: `http://localhost:3000`
- API health: `http://localhost:4000/api/v1/health`
- Swagger UI: `http://localhost:4000/api/docs`

### Sample Reconciliation Data

Two starter CSV statements are included in `data/sample-statements/`:
- `clean-match.csv` — happy-path bank rows aligned with seeded entries.
- `messy-edge-cases.csv` — duplicate rows, date skews (±2 days), unrecorded bank fees, and malformed rows.

Generate a 5,000-row benchmark statement locally (ignored by Git):

```bash
pnpm data:generate
```

---

## Repository Structure

```text
ledgerflow/
├── apps/
│   ├── api/                 # NestJS 11 + Prisma 6 + BullMQ + Swagger
│   └── web/                 # Next.js 15 + Tailwind CSS + Recharts + TanStack Query
├── packages/
│   └── shared/              # Shared Zod schemas, error codes, bigint money helpers
├── data/sample-statements/  # Realistic CSV bank statements for demo/testing
├── docs/                    # Architecture, DB schema, API examples & ADRs
├── infra/postgres/          # PostgreSQL bootstrap extensions (pgcrypto, citext)
├── scripts/                 # Benchmark dataset generator
└── .github/                 # CI workflow, PR & Issue templates
```

---

## Testing & Benchmarks

```bash
pnpm test        # Unit tests (packages/shared + apps/api)
pnpm test:int    # PostgreSQL integration & concurrency tests (Week 2+)
pnpm test:e2e    # Playwright golden-path E2E tests (Week 4+)
```

| Metric | Result |
| :--- | :--- |
| Concurrent duplicate `Idempotency-Key` requests | `[TBD — run Week 2 integration test]` |
| CSV reconciliation import (5,000 rows) | `[TBD — run Week 4 benchmark]` |
| Ledger balance trigger rejection tests | `[TBD — run Week 2 integration test]` |

---

## Roadmap

- [x] **v0.1.0 Foundation:** Monorepo, Docker Compose, Prisma schema, SQL invariant triggers, seed script, shared money/schema package, CI & ADRs
- [ ] **v0.5.0 Core Ledger:** Auth/RBAC, Demo Login, Chart of Accounts, Journal posting & reversals, Idempotency-Key, concurrency integration tests
- [ ] **v0.8.0 Reconciliation & Analytics:** Async CSV import (BullMQ), exact/fuzzy matcher, 2-column workbench, Cashflow/P&L/Trial Balance dashboard, Budgets
- [ ] **v1.0.0 Production Polish:** Playwright E2E, benchmarks, live demo deployment (Vercel + Render + Neon + Upstash), screenshots & demo GIF

---

## License

MIT — see [LICENSE](LICENSE).
