# MSaada

**MSaada** is a privacy-first WhatsApp mental-health information, vetted service directory, and anonymous counsellor referral platform built for students, staff, and community members around **Dedan Kimathi University of Technology (DeKUT), Nyeri, Kenya**.

> **Important:** MSaada is **not** an emergency service and **not** therapy. Every information response includes a non-emergency disclaimer and the configurable national helpline.

---

## Architecture

Monorepo managed with `pnpm` workspaces (TypeScript strict mode, Node.js 20+):

- `packages/shared` (`@msaada/shared`) — Shared TypeScript types, Zod validation schemas, bilingual (`en` / `sw`) bot message copy, R8 disclaimer & date formatters, and English/Kiswahili/Sheng risk keyword detector.
- `apps/webhook` (`@msaada/webhook`) — Node.js + Express backend:
  - `GET /webhook` & `POST /webhook` for Meta WhatsApp Cloud API (HMAC-SHA256 signature verification, idempotent `wa_message_id`, HMAC anonymous ID, AES-256-GCM encrypted phone storage in `contact_secrets`, interactive bot state machine, typed fallbacks, risk escalation, `STOP` opt-out).
  - `POST /api/send` protected by Supabase JWT verification + active counsellor check, decrypting phone numbers strictly server-side, enforcing the WhatsApp 24-hour reply window, and writing audit logs.
  - Scheduled retention purge job deleting message bodies N days after `CLOSED` status while preserving aggregate `daily_stats`.
- `apps/dashboard` (`@msaada/dashboard`) — Calm, accessible (WCAG AA) React + Vite + Tailwind CSS counsellor & coordinator web app:
  - Supabase Auth login, 3-column Realtime Inbox (`Waiting` / `My chats` / `Closed`), Priority risk queue + 15-minute SLA timers, 24-hour window indicator, Quick Replies, Content Manager (`verified_resources` & `service_directory`), Settings (`app_config` & counsellor management), and Insights (aggregate-only analytics).
- `supabase/` — PostgreSQL migrations, strict Row-Level Security (RLS) policies, `counselor_conversations` view, retention SQL function, and development seed data.
- `scripts/simulate.ts` — Signed webhook payload simulator for local testing without a real WhatsApp phone.

---

## Quick Start (Local Development)

### 1. Prerequisites

- **Node.js** >= 20
- **pnpm** >= 9 (`npm install -g pnpm`)
- **Supabase project** (local via Supabase CLI + Docker, or a hosted dev Supabase project)

### 2. Install Dependencies

```bash
pnpm install
```

### 3. Configure Environment

```bash
cp .env.example .env
cp .env.example apps/dashboard/.env.local
```

Generate 32-byte keys for `PHONE_HASH_SECRET` and `PHONE_ENC_KEY`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Fill in `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `VITE_SUPABASE_*` variables.

### 4. Apply Database Migrations & Seed Data

Apply `supabase/migrations/*.sql` and `supabase/seed.sql` via Supabase CLI (`supabase db reset`) or the Supabase SQL Editor.

### 5. Run Tests

```bash
pnpm test
pnpm typecheck
pnpm lint
```

### 6. Start Services Locally

In two terminals:

```bash
pnpm dev:webhook     # http://localhost:3001
pnpm dev:dashboard   # http://localhost:5173
```

### 7. Test Without a Phone (Simulator)

```bash
pnpm simulate
```

---

## Documentation

- [Assumptions & Pre-Launch Checklist](ASSUMPTIONS.md)
- [Meta WhatsApp Cloud API Setup](docs/META_SETUP.md)
- [Testing & Requirements Traceability (R1–R9)](docs/TESTING.md)
- [Deployment Guide (Vercel + Render/Railway/Fly)](docs/DEPLOYMENT.md)
