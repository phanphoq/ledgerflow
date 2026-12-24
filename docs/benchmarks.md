# Reconciliation & Engine Benchmarks

Measured locally using `pnpm data:benchmark` (Node.js `v26.13.0`, Windows x64) against the compiled TypeScript engine (`apps/api/dist/modules/reconciliation/reconciliation.matcher.js`).

| Stage | Dataset | Measured Time | Output |
| :--- | :--- | ---: | :--- |
| CSV Parse + Validation + SHA-256 Dedupe Hash | `5,000` rows (`data/generated/large-5000-rows.csv`) | `80.4 ms` | `5,000` parsed, `0` errors, `0` skipped |
| Exact / Fuzzy Reconciliation Matcher | `5,000` bank rows × `1,000` candidate journal entries | `330.3 ms` | `1,000 / 1,000` matched |
| **Total (Parse + Match)** | `5,000` rows | **`411.2 ms`** | ~`12,160` rows/sec in-memory |

## Reproduce Locally

```bash
pnpm --filter @ledgerflow/api build
pnpm data:benchmark
```

> **Note:** End-to-end DB ingestion time additionally depends on PostgreSQL network latency and whether BullMQ (`ENABLE_QUEUE=true`) is enabled.
