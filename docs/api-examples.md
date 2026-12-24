# API Examples (Planned & Active Endpoints)

Base URL (local): `http://localhost:4000/api/v1`

> Interactive OpenAPI docs are served at `http://localhost:4000/api/docs`.

## 1. Health Check (Active in `v0.1.0`)

```bash
curl http://localhost:4000/api/v1/health
```

## 2. Demo Login (Week 1)

```bash
curl -X POST http://localhost:4000/api/v1/auth/demo \
  -H "Content-Type: application/json"
```

## 3. Post a Balanced Double-Entry Journal (Week 2)

```bash
curl -X POST http://localhost:4000/api/v1/workspaces/<WORKSPACE_ID>/journal-entries \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: 550e8400-e29b-41d4-a716-446655440000" \
  -d '{
    "entryDate": "2026-12-20",
    "description": "Thu doanh thu goi SaaS thang 12",
    "referenceCode": "SAAS-202612-001",
    "postImmediately": true,
    "lines": [
      { "accountId": "<BANK_ACCOUNT_ID>", "direction": "DEBIT", "amountMinor": "12500000" },
      { "accountId": "<REVENUE_ACCOUNT_ID>", "direction": "CREDIT", "amountMinor": "12500000" }
    ]
  }'
```

## 4. Reverse a Posted Entry (Week 2)

```bash
curl -X POST http://localhost:4000/api/v1/workspaces/<WORKSPACE_ID>/journal-entries/<ENTRY_ID>/reverse \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Idempotency-Key: 7d2f24d1-9d2a-4c31-9af4-5b6a9a223344" \
  -H "Content-Type: application/json" \
  -d '{ "reason": "Entered duplicate customer invoice" }'
```

## 5. Upload Bank Statement CSV for Reconciliation (Week 3)

```bash
curl -X POST http://localhost:4000/api/v1/workspaces/<WORKSPACE_ID>/reconciliation/statements \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -F "file=@data/sample-statements/clean-match.csv"
```
