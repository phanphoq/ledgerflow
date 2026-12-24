# Contributing to LedgerFlow

Thank you for contributing to **LedgerFlow**! This project follows a clean engineering workflow designed to stay easy to read, test, and review.

## Local Setup

```bash
cp .env.example .env
pnpm install
pnpm db:up
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

## Branching & Commit Convention

1. Create a short-lived branch from `main`:
   - `feat/<scope>-<short-description>`
   - `fix/<scope>-<short-description>`
   - `test/<scope>-<short-description>`
   - `docs/<scope>-<short-description>`
   - `chore/<scope>-<short-description>`
2. Follow **Conventional Commits** (enforced by `commitlint`):
   - `feat(ledger): enforce balanced journal deferred trigger`
   - `fix(reconciliation): skip duplicate bank statement rows`
   - `test(ledger): add concurrent idempotency race condition test`
   - `docs(adr): document bigint minor-unit storage rationale`
3. Keep Pull Requests focused (ideally < 400 lines changed) and verify CI passes.

## Quality Checklist Before Opening a PR

- [ ] `pnpm lint` passes
- [ ] `pnpm typecheck` passes
- [ ] `pnpm test` passes (and `pnpm test:int` if touching DB/ledger/reconciliation)
- [ ] Any monetary field uses `BIGINT` (`bigint` in TypeScript) minor units — never `float`
- [ ] Any schema change includes a migration and updates `docs/database.md` if needed
- [ ] New architectural trade-offs include a brief ADR in `docs/adr/`

## Financial Invariants (Do Not Break)

1. Posted journal entries must remain **balanced** (`SUM(DEBIT) == SUM(CREDIT)`).
2. Posted journal entries and lines are **immutable** — use reversal entries instead of `UPDATE`/`DELETE`.
3. Every mutating financial endpoint must support `Idempotency-Key`.
4. Every workspace query must be scoped by `workspace_id` derived from the verified membership guard.
