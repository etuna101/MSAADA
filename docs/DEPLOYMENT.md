# MSaada Deployment Guide

Production topology:

- **Database, Auth & Realtime**: Supabase (hosted PostgreSQL)
- **Webhook & Send API (`apps/webhook`)**: Render, Railway, or Fly.io (Node 20 Docker container over HTTPS)
- **Counsellor Dashboard (`apps/dashboard`)**: Vercel (static Vite SPA)

---

## 1. Prepare Supabase Production Project

1. Create a new Supabase project in a region close to Kenya (e.g. `eu-west-1` or `af-south-1` if available).
2. Run all migrations in order (`supabase/migrations/202612020001_*.sql` through `0004_*.sql`) using Supabase CLI (`supabase db push`) or the SQL Editor.
3. Run a curated production seed (DO NOT use dummy dev accounts from `supabase/seed.sql` in production!):
   - Insert reviewed `verified_resources` and `service_directory` entries.
   - Set verified `national_helpline`, `service_hours`, `privacy_notice`, `risk_keywords`, and `retention_days` in `app_config`.
   - Create your initial admin user in **Authentication -> Users**, then insert their `user_id` into `public.counselors` with `role = 'admin'`.
4. Confirm **Database -> Replication** has `conversations` and `messages` enabled in `supabase_realtime`.

---

## 2. Deploy Webhook Server (`apps/webhook`)

Meta requires a public **HTTPS** endpoint with a valid TLS certificate.

### Option A: Render / Railway (Dockerfile)

1. Create a Web Service connected to your repository, using Dockerfile path **`apps/webhook/Dockerfile`** and build context **`.`** (monorepo root).
2. Set health check path to **`/health`**.
3. Configure environment variables:
   - `NODE_ENV=production`
   - `PORT=3001`
   - `DASHBOARD_ORIGIN=https://your-dashboard.vercel.app`
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   - `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`
   - `WHATSAPP_TEMPLATE_REENGAGE_NAME=msaada_counselor_followup`
   - `PHONE_HASH_SECRET` (generate fresh 32-byte hex: `openssl rand -hex 32`)
   - `PHONE_ENC_KEY` (generate fresh 32-byte hex: `openssl rand -hex 32`)
   - `RETENTION_DAYS=30`
4. Verify `GET https://your-webhook-host/health` returns `{"status":"ok","service":"msaada-webhook"}`.

### Option B: Fly.io

1. `fly launch --dockerfile apps/webhook/Dockerfile --no-deploy`
2. Set secrets with `fly secrets set ...`
3. `fly deploy`

---

## 3. Deploy Dashboard (`apps/dashboard`) on Vercel

1. Import the repository in Vercel.
2. Set **Root Directory** to **`apps/dashboard`**.
3. Set **Build Command** (from monorepo root or workspace):
   - Recommended: leave Root Directory as repo root OR configure Install/Build command:
     - Build Command: `pnpm --filter @msaada/shared build && pnpm --filter @msaada/dashboard build`
     - Output Directory: `apps/dashboard/dist`
4. Set Environment Variables in Vercel:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_WEBHOOK_API_URL=https://your-webhook-host`
     _(Never add `SUPABASE_SERVICE_ROLE_KEY`, `PHONE_ENC_KEY`, or `WHATSAPP_TOKEN` to Vercel!)_
5. Deploy and copy your Vercel URL into the webhook server's `DASHBOARD_ORIGIN` variable.

---

## 4. Pre-Launch Checklist

- [ ] Replace `PLACEHOLDER-VERIFY-1199` in Settings with the verified Kenyan national helpline.
- [ ] Replace all `REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT` topic articles and click **Mark as verified today**.
- [ ] Complete native Kiswahili review of `packages/shared/src/messages.ts` and `verified_resources.body_sw` (remove `[NEEDS NATIVE REVIEW]` tags).
- [ ] Verify all 5 `service_directory` numbers, hours, and campus locations.
- [ ] Confirm `POST /webhook` rejects unsigned requests (`401`) and `contact_secrets` is inaccessible to counsellors.
