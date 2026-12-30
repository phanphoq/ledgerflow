# Free-Tier Deployment Guide (0 VND)

LedgerFlow is architected to deploy cleanly on free tiers for live portfolio demos:

| Component | Provider | Notes |
| :--- | :--- | :--- |
| PostgreSQL 16 | **Neon** or **Supabase** | Copy both pooled (`DATABASE_URL`) and direct (`DIRECT_URL`) strings |
| Redis 7 (optional) | **Upstash** | Optional — `ENABLE_QUEUE=false` runs reconciliation cleanly in-process |
| NestJS API | **Render** (`render.yaml`) | Docker build from `apps/api/Dockerfile`; auto-enables extensions, migrates & seeds demo workspace on boot |
| Next.js Web | **Vercel** (`apps/web/vercel.json`) | Root directory set to `apps/web` |

## Deployment Steps

1. **Create PostgreSQL 16 database** on [Neon](https://neon.tech) (or Supabase):
   - Copy the **Pooled** connection string (`DATABASE_URL`) and **Direct** connection string (`DIRECT_URL`).
   - Append `?schema=public` if missing (Neon works with `?sslmode=require&schema=public`).
2. **Deploy API on [Render](https://render.com):**
   - Click **New → Blueprint** and select `phanphoq/ledgerflow` (Render reads `render.yaml` automatically).
   - Fill `DATABASE_URL`, `DIRECT_URL`, and `CORS_ORIGIN` (initially `http://localhost:3000`, then update to your Vercel URL once step 3 finishes).
   - On first boot, the container automatically enables `pgcrypto` + `citext`, runs `prisma migrate deploy`, seeds `Acme Studio Demo` (`AUTO_SEED_DEMO=true`), and starts on `0.0.0.0:4000`.
   - Verify: `https://<your-render-service>.onrender.com/api/v1/health` returns `{"status":"ok",...}`.
3. **Deploy Web on [Vercel](https://vercel.com):**
   - Import `phanphoq/ledgerflow`, set **Root Directory** to `apps/web`.
   - Add Environment Variables:
     - `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com/api/v1`
     - `NEXT_PUBLIC_DEMO_ENABLED=true`
   - Deploy, then copy the resulting Vercel URL (`https://<your-app>.vercel.app`) back into Render's `CORS_ORIGIN`.
4. **Update `README.md` & GitHub About** with your live demo URL.
   *(Note: Render free tier sleeps after ~15m idle; the `/login` page already displays a friendly wake-up hint after 2.5s.)*
