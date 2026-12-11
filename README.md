# MSaada

**MSaada** is a privacy-first WhatsApp mental-health information, vetted service directory, and anonymous counsellor referral platform built for students, staff, and community members around **Dedan Kimathi University of Technology (DeKUT), Nyeri, Kenya**.

> **Important:** MSaada is **not** an emergency service and **not** therapy. Every information response includes a non-emergency disclaimer and the configurable national helpline.

---

## Architecture

Monorepo managed with `pnpm` workspaces (TypeScript strict mode, Node.js 20+):

- `packages/shared` (`@msaada/shared`) — Shared TypeScript types, Zod validation schemas, bilingual (`en` / `sw`) bot message copy, R8 disclaimer & date formatters, and English/Kiswahili/Sheng risk keyword detector.
- `apps/webhook` (`@msaada/webhook`) — Node.js + Express backend:
  - `GET /webhook` & `POST /webhook` for Meta WhatsApp Cloud API (HMAC-SHA256 signature verification, idempotent `wa_message_id`, HMAC anonymous ID, AES-256-GCM encrypted phone storage in `contact_secrets`, interactive bot state machine, typed fallbacks, risk escalation, `STOP` opt-out).
  - `POST /api/send`, `POST /api/conversations/:id/close`, and `POST /api/admin/counselors/invite` protected by Supabase JWT verification + active counsellor/admin checks, decrypting phone numbers strictly server-side, enforcing the WhatsApp 24-hour reply window, and writing audit logs.
  - Scheduled retention purge job deleting message bodies N days after `CLOSED` status while preserving aggregate `daily_stats`.
- `apps/dashboard` (`@msaada/dashboard`) — Calm, accessible (WCAG AA) React + Vite + Tailwind CSS counsellor & coordinator web app:
  - Supabase Auth login, 3-column Realtime Inbox (`Waiting` / `My chats` / `Closed`), Priority risk queue + 15-minute SLA timers, 24-hour window indicator, Quick Replies, Content Manager (`verified_resources` & `service_directory`), Settings (`app_config` & counsellor management), and Insights (aggregate-only analytics).
- `supabase/` — PostgreSQL migrations, strict Row-Level Security (RLS) policies, `counselor_conversations` view, retention SQL function, and development seed data.
- `scripts/simulate.ts` — Signed webhook payload simulator for local testing without a real WhatsApp phone.

---

## Quick Start (Run & Review Locally)

### 1. Prerequisites

- **Node.js** >= 20
- **pnpm** >= 9 (`npm install -g pnpm`)
- A **Supabase project** (hosted free tier or local Supabase CLI)

### 2. Install Dependencies

```bash
pnpm install
```

### 3. Configure Environment

```bash
cp .env.example .env
cp .env.example apps/dashboard/.env.local
```

Generate 32-byte hex keys for `PHONE_HASH_SECRET` and `PHONE_ENC_KEY`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Fill in `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`.

### 4. Apply Database Migrations & Seed Data

In your Supabase SQL Editor (or `supabase db reset`), run in order:

1. `supabase/migrations/202612020001_initial_schema.sql`
2. `supabase/migrations/202612020002_rls_policies.sql`
3. `supabase/migrations/202612020003_functions_and_retention.sql`
4. `supabase/migrations/202612020004_processed_webhooks.sql`
5. `supabase/seed.sql` (development dummy data + dummy login accounts, e.g. `admin1@msaada.local` / `ChangeMeDev123!`)

### 5. Start the App

Run both the webhook server (`http://localhost:3001`) and the dashboard (`http://localhost:5173`) with one command:

```bash
npm run dev
```

_(Or `pnpm dev`)_

### 6. Test Without a Real Phone (Simulator)

In a second terminal while `npm run dev` is running:

```bash
npm run simulate              # Scripted student -> counsellor handoff flow
npm run simulate -- --risk    # Also triggers an R9 Priority risk escalation
npm run simulate -- --interactive
```

### 7. Run All Automated Checks

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

---

## Documentation

- [Assumptions & Pre-Launch Checklist](ASSUMPTIONS.md)
- [Meta WhatsApp Cloud API Setup](docs/META_SETUP.md)
- [Testing & Requirements Traceability (R1–R9)](docs/TESTING.md)
- [Deployment Guide (Vercel + Render/Railway/Fly)](docs/DEPLOYMENT.md)
