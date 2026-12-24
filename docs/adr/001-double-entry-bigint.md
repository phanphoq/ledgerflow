# ADR-001: Double-Entry Ledger with `BIGINT` Minor Units

- **Status:** Accepted
- **Date:** 2026-12-24

## Context

Financial applications suffer subtle bugs when storing balances as IEEE-754 floats (`0.1 + 0.2 !== 0.3`) or storing mutable single-row "transactions" whose history is overwritten during edits.

## Decision

1. Model all financial events as **double-entry journals** (`journal_entries` + `journal_lines`) where every posted entry has `>= 2` lines and `SUM(DEBIT) == SUM(CREDIT)`.
2. Store every monetary amount as signed/unsigned **`BIGINT` integer minor units** (`VND`: đồng, exponent `0`; `USD`: cents, exponent `2`). Over JSON APIs, pass monetary amounts as **integer strings** (e.g. `"150000"`) to avoid JS `Number.MAX_SAFE_INTEGER` precision loss.
3. Enforce balance and immutability rules in **PostgreSQL triggers** in addition to application-layer Zod/service validation.

## Consequences

- **Pros:** Zero floating-point drift; database rejects corrupted writes even from raw SQL/scripts; clean auditability via reversal entries.
- **Cons:** Slightly more complex queries and JSON serialization (`BigInt` -> string); requires explicit `DRAFT -> lines -> POSTED` lifecycle inside transactions.
- **Alternative considered:** `NUMERIC(19, 4)` — also exact, good for multi-currency FX math, and can be adopted later when P2 multi-currency conversion is introduced.
