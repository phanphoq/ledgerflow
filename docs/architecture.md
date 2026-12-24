# System Architecture

## 1. High-Level Topology

```mermaid
flowchart LR
  Client["Next.js 15 Web App (Vercel)"] -->|"HTTPS / JSON + Idempotency-Key"| API["NestJS 11 API (Render / Railway)"]
  API -->|"Prisma + Raw SQL Locks"| PG["PostgreSQL 16 (Neon / Supabase)"]
  API -->|"BullMQ + Rate Limit + Cache"| Redis["Redis 7 (Upstash)"]
  API -->|"CSV Uploads"| Storage["Local Disk (dev) / Object Storage (prod)"]
```

For an MVP / Intern portfolio deployment, the **BullMQ worker runs inside the NestJS process** (togglable via `ENABLE_QUEUE=false` on constrained free-tier Redis quotas). The processor remains isolated in its own module so it can be split into a dedicated worker deployment without changing domain logic.

## 2. Idempotent Journal Posting Sequence

```mermaid
sequenceDiagram
  autonumber
  actor U as Client
  participant API as LedgerService
  participant DB as PostgreSQL 16
  participant Cache as Redis

  U->>API: POST /api/v1/journal-entries (Idempotency-Key)
  API->>DB: Lookup idempotency_keys(workspace_id, key)
  alt Already COMPLETED with same request hash
    DB-->>API: Stored status + response body
    API-->>U: Replay stored response (no duplicate entry)
  else Already COMPLETED with different request hash
    API-->>U: 409 IDEMPOTENCY_KEY_CONFLICT
  else New key
    API->>DB: BEGIN
    API->>DB: INSERT idempotency_keys(status = PROCESSING)
    API->>DB: SELECT accounts WHERE id IN (...) ORDER BY id ASC FOR UPDATE
    API->>DB: INSERT journal_entries(status = DRAFT)
    API->>DB: INSERT journal_lines(...)
    API->>DB: UPDATE journal_entries SET status = POSTED
    Note over DB: Immutability & deferred balance triggers verify invariants
    API->>DB: Update accounts.cached_balance_minor & daily_account_balances
    API->>DB: INSERT audit_logs & mark idempotency_keys = COMPLETED
    API->>DB: COMMIT
    API->>Cache: Invalidate workspace analytics cache keys
    API-->>U: 201 Created
  end
```

## 3. Security & Multi-Tenancy Boundaries

- **Auth:** Short-lived JWT Access Token (`15m`) + rotated hashed Refresh Token (`7d`). Passwords hashed with `bcryptjs`.
- **RBAC:** Every workspace endpoint enforces a membership guard resolving role (`OWNER`, `ACCOUNTANT`, `VIEWER`) from `workspace_members`.
- **Tenant isolation:** Queries never trust a client-supplied `workspaceId` without matching `(workspace_id, user_id)` membership; DB trigger `assert_journal_entry_balanced` also prevents journal lines from pointing to accounts belonging to another workspace.
- **Demo safety:** Demo accounts cannot change passwords, invite external emails, or delete the demo workspace (`DEMO_ACTION_FORBIDDEN`).

## 4. Module Boundaries (`apps/api/src/modules/`)

- `auth`: Registration, login, refresh rotation, 1-click demo login, guards.
- `workspaces`: Workspace creation, membership management.
- `accounts`: Chart of Accounts CRUD & signed balance inspection.
- `ledger`: Journal posting, reversal entries, idempotency interceptor/service, concurrency locking.
- `reconciliation`: CSV ingestion, BullMQ parser, exact/fuzzy matching engine, confirmation API.
- `budgets`: Monthly/quarterly spending limits and threshold alerts.
- `analytics`: KPI summary, cashflow series, P&L breakdown, Trial Balance.
- `exports`: Streamed CSV report downloads.
- `audit`: Read-only audit trail query endpoint.
