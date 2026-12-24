# Database Design & Financial Invariants

## Entity-Relationship Diagram

```mermaid
erDiagram
  users ||--o{ workspace_members : joins
  workspaces ||--o{ workspace_members : has
  workspaces ||--o{ accounts : owns
  workspaces ||--o{ journal_entries : records
  journal_entries ||--|{ journal_lines : contains
  accounts ||--o{ journal_lines : referenced_by
  workspaces ||--o{ bank_statements : imports
  bank_statements ||--o{ bank_statement_lines : parses
  bank_statement_lines ||--o| reconciliation_matches : matched_via
  journal_entries ||--o| reconciliation_matches : matched_to
  workspaces ||--o{ budgets : tracks
  accounts ||--o{ budgets : limits
  workspaces ||--o{ idempotency_keys : guards
  workspaces ||--o{ audit_logs : logs
  accounts ||--o{ daily_account_balances : aggregates
```

## Applying the Custom SQL Invariant Migration

Prisma schema files cannot natively express `DEFERRABLE` constraint triggers or cross-row balance assertions. Those rules live in [001_ledger_invariants.sql](../apps/api/prisma/sql/001_ledger_invariants.sql).

After running the first `prisma migrate dev --name init`:

```bash
pnpm --filter @ledgerflow/api prisma migrate dev --create-only --name ledger_invariants
# Copy apps/api/prisma/sql/001_ledger_invariants.sql into the generated migration.sql
pnpm db:migrate:deploy
```

## Enforced Invariants Summary

| Constraint / Trigger | Table(s) | Guarantee |
| :--- | :--- | :--- |
| `chk_journal_lines_positive_amount` | `journal_lines` | Rejects zero or negative amounts (`amount_minor > 0`). |
| `ct_journal_entries_balanced` | `journal_entries` | Deferred trigger verifies `>= 2` lines, `SUM(DEBIT) == SUM(CREDIT)`, same workspace & currency on commit. |
| `tg_journal_entries_immutable` | `journal_entries` | Blocks deletion of `POSTED`/`REVERSED` rows and restricts updates solely to `POSTED -> REVERSED` (status/timestamp only). |
| `tg_journal_lines_immutable` | `journal_lines` | Blocks `INSERT`/`UPDATE`/`DELETE` once parent journal entry is `POSTED` or `REVERSED`. |
| `UNIQUE (workspace_id, key)` | `idempotency_keys` | Guarantees exactly-once key tracking per workspace. |
| `UNIQUE (statement_id, dedupe_hash)` | `bank_statement_lines` | Prevents importing duplicate rows inside the same statement upload. |
| `UNIQUE (reversal_of_id)` | `journal_entries` | Prevents reversing the same posted entry twice. |

## Recommended Lifecycle for Posting an Entry

Always execute inside a single PostgreSQL transaction:
1. Insert `journal_entries` with `status = 'DRAFT'`.
2. Insert all `journal_lines` (at least 2 lines, balanced, matching currency).
3. Update `journal_entries` to `status = 'POSTED'`, `posted_at = NOW()`.
4. Update `accounts.cached_balance_minor` (after locking accounts `ORDER BY id ASC FOR UPDATE`) and upsert `daily_account_balances`.
