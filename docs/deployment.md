# Free-Tier Deployment Guide (0 VND)

LedgerFlow is architected to deploy cleanly on free tiers for live portfolio demos:

| Component | Provider | Notes |
| :--- | :--- | :--- |
| PostgreSQL 16 | **Neon** or **Supabase** | Copy both pooled (`DATABASE_URL`) and direct (`DIRECT_URL`) strings |
| Redis 7 (optional) | **Upstash** | Set `ENABLE_QUEUE=false` on Render if staying under monthly Redis command caps |
| NestJS API | **Render** (`render.yaml`) | Docker build from `apps/api/Dockerfile`; free tier sleeps after ~15m idle |
| Next.js Web | **Vercel** (`apps/web/vercel.json`) | Root directory set to `apps/web` |

## Deployment Steps

1. **Create PostgreSQL 16 database** on Neon/Supabase and enable extensions (`pgcrypto`, `citext` via `infra/postgres/init.sql`).
2. **Apply migrations and seed demo workspace** from your machine:
   ```powershell
   $env:DATABASE_URL="<NEON_POOLED_URL>"
   $env:DIRECT_URL="<NEON_DIRECT_URL>"
   pnpm db:migrate:deploy
   pnpm db:seed
   ```
3. **Deploy API on Render:** Connect the GitHub repo, detect `render.yaml`, supply `DATABASE_URL`, `DIRECT_URL`, `CORS_ORIGIN` (your Vercel URL), and optional `REDIS_URL`. Health check path: `/api/v1/health`.
4. **Deploy Web on Vercel:** Import `phanphoq/ledgerflow`, set **Root Directory** to `apps/web`, and configure:
   - `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com/api/v1`
   - `NEXT_PUBLIC_DEMO_ENABLED=true`
5. **Update `README.md`** with your live URLs and screenshots from `docs/assets/`.
