# ADR-002: Idempotency Keys and Sorted Row-Level Locking

- **Status:** Accepted
- **Date:** 2026-12-24

## Context

Network timeouts cause clients and payment webhooks to retry mutating requests. Without idempotency, a retried transfer can post duplicate journal entries. Concurrent transfers affecting the same two accounts (`A -> B` and `B -> A`) can also deadlock if locks are acquired in opposite orders.

## Decision

1. Require an `Idempotency-Key` header on all journal-posting and reversal endpoints, scoped by `(workspace_id, key)`.
2. Store a SHA-256 `request_hash` alongside the key:
   - Same key + same hash + `COMPLETED` → replay stored HTTP response.
   - Same key + different hash → return `409 Conflict` (`IDEMPOTENCY_KEY_CONFLICT`).
   - Same key + `PROCESSING` → return `409` (`IDEMPOTENCY_IN_PROGRESS`) so the caller retries cleanly.
3. Before updating `accounts.cached_balance_minor`, acquire PostgreSQL row locks via `SELECT id FROM accounts WHERE id = ANY($1) ORDER BY id ASC FOR UPDATE`.

## Consequences

- **Pros:** Eliminates duplicate charges on retries; deterministic lock ordering eliminates classic AB/BA deadlocks; works across horizontally scaled API instances.
- **Cons:** Requires periodic cleanup of expired `idempotency_keys`; slight write contention on hot cash/bank accounts (acceptable for SMB/demo throughput).
