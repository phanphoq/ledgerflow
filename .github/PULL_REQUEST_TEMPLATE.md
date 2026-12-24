## Summary

<!-- Briefly describe what changed and why. Link related issue(s). -->

Closes #

## Type of Change

- [ ] `feat` (new feature)
- [ ] `fix` (bug fix)
- [ ] `test` (tests only)
- [ ] `docs` (documentation / ADR)
- [ ] `chore` / `ci` / `refactor`

## Financial & Security Checklist

- [ ] Monetary values use `BIGINT` / `bigint` minor units (no floats)
- [ ] Posted ledger entries remain balanced and immutable
- [ ] Mutating financial endpoints enforce `Idempotency-Key`
- [ ] Workspace queries are strictly scoped by verified membership
- [ ] Database migrations / docs updated if schema changed

## Verification

<!-- Paste commands run and brief results (e.g., unit tests, integration tests, screenshots). -->

- [ ] `pnpm typecheck`
- [ ] `pnpm test`
- [ ] `pnpm build`
