# ADR-003: Asynchronous CSV Reconciliation & Exact/Fuzzy Matching

- **Status:** Accepted
- **Date:** 2026-12-24

## Context

Bank statements exported as CSV can contain thousands of rows, duplicate exports, unrecorded bank fees, and settlement dates shifted by 1–3 days relative to internal bookkeeping dates. Parsing synchronously risks request timeouts and poor UX.

## Decision

1. Persist upload metadata in `bank_statements` (`PENDING`) and enqueue parsing via **BullMQ** (with an env flag `ENABLE_QUEUE=false` fallback for tight free-tier Redis quotas).
2. Compute a per-row `dedupe_hash` (SHA-256 of normalized date, amount, description, reference) with a unique index per statement to skip duplicate lines deterministically.
3. Score candidate matches in two tiers:
   - **EXACT (`confidence = 100`):** identical signed bank-account impact, exact amount, exact `reference_code` match (or exact date + unique amount).
   - **FUZZY (`confidence = 55–90`):** exact amount within `±3` calendar days and normalized description/reference token overlap.
4. Auto-confirm only unambiguous `EXACT` matches; surface `FUZZY` and `UNMATCHED` rows in a 2-column workbench for human approval or quick-booking (e.g. bank fees).

## Consequences

- **Pros:** Non-blocking uploads, resilient error reporting per row, full audit trail (`confirmed_by_id`, `confirmed_at`), zero double-matching thanks to unique indexes on `reconciliation_matches`.
- **Cons:** Split-payment (1 bank row to N journal entries) is intentionally out of scope for MVP and noted as a future enhancement.
