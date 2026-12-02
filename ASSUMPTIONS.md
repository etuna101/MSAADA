# MSaada — Assumptions & Pre-Launch Placeholders

This document records every engineering assumption made during autonomous build-out, and every placeholder that **must be reviewed and replaced** by the MSaada team and DeKUT Counselling Unit before production launch.

## Placeholders That MUST Be Replaced Before Launch

1. **National Helpline Number (`NATIONAL_HELPLINE`)**
   - Current placeholder in seed data (`app_config.national_helpline`) and fallback env: `PLACEHOLDER-VERIFY-HELPLINE` (e.g., verify whether to display Kenya Red Cross `1199`, Befrienders Kenya, Kamili / Chiromo, or `999`/`112` emergency services).
   - Where to update: Dashboard -> Settings -> National Helpline (stored in `app_config`) and `NATIONAL_HELPLINE_FALLBACK` in `.env`.

2. **Verified Information Topics (`verified_resources`)**
   - All 6 seeded topics (`exam_stress`, `sleep`, `anxiety`, `low_mood`, `helping_friend`, `grief_loss`) contain dummy placeholder copy clearly prefixed with `REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT`.
   - Must be reviewed, edited, and marked verified by the DeKUT Counselling Unit via Dashboard -> Content Manager.

3. **Kiswahili Translations (`packages/shared/src/messages.ts` & `verified_resources.body_sw`)**
   - Every Kiswahili bot message and resource body is marked `NEEDS NATIVE REVIEW`.
   - A fluent Kenyan Kiswahili speaker (ideally from DeKUT Counselling / Peer Counsellors) must review tone, warmth, clarity, and non-clinical accuracy.

4. **Service Directory (`service_directory`)**
   - Seeded with 5 dummy entries (DeKUT Campus Counselling Unit, Nyeri County Referral Hospital Mental Health Unit, Kenya Red Cross Tele-counselling, Befrienders Kenya, NACADA Helpline) with placeholder phone numbers (`+25470000000X`) and hours.
   - Verify exact campus office location, extensions, operating hours, and external referral contacts before launch.

5. **Service Hours & Timezone (`app_config.service_hours`)**
   - Assumed Africa/Nairobi (`EAT`, UTC+3), Monday to Friday, 08:00 to 20:00, closed weekends and public holidays unless updated by admin.
   - Configurable in Dashboard -> Settings.

6. **Seeded Counsellor Accounts (`supabase/seed.sql`)**
   - Three dummy counsellor accounts (`counselor1@msaada.local`, `coordinator1@msaada.local`, `admin1@msaada.local`) are seeded for local testing only.
   - Remove or rotate passwords and create real DeKUT staff accounts before staging/production deployment.

7. **WhatsApp Re-engagement Template (`WHATSAPP_TEMPLATE_REENGAGE_NAME`)**
   - Assumed a pre-approved Meta utility template named `msaada_counselor_followup` with 1 variable (`{{1}}` = session reference code, e.g., `MS-4092`) for replying after the 24-hour WhatsApp customer service window closes.
   - Must be submitted and approved in Meta Business Manager before relying on out-of-window replies.

---

## Engineering & Product Assumptions

1. **Phone Number Format (E.164)**:
   - Meta Cloud API delivers `from` as digits without `+` (e.g., `254712345678`). We normalize all incoming phone numbers to E.164 (`+254712345678`) before computing `HMAC-SHA256` and `AES-256-GCM` encryption so hashes and ciphertexts are consistent.

2. **Session Code Format & Uniqueness**:
   - Session codes use `"MS-" + 4 digits` (`MS-1000` to `MS-9999`), generated with `crypto.randomInt(1000, 10000)` and retried on unique constraint collision. Displayed to counsellors as `User #4092` (extracted from `MS-4092`) and to users as `MS-4092`.

3. **Language Selection**:
   - Default language is English (`en`). Users can switch to Kiswahili (`sw`) via typed keywords (`kiswahili`, `swahili`, `sw`) or `english`/`en`, and `conversation.language` persists their preference.

4. **BOT Mode Data Minimization**:
   - While `conversation.status === 'BOT'`, free-text user messages are **never** stored in `messages`. Only structured menu choices / topic views are recorded in `daily_stats` and `conversation.bot_state`.
   - Once a user enters `WAITING_HUMAN` or `HUMAN` mode, incoming user messages are stored in `messages` so the counsellor can read and reply to them.
   - If a user sends a risk/self-harm phrase in `BOT` mode, the bot immediately triggers R9 escalation (`risk_flag = true`, priority queue alert, calm helpline message + human offer) without logging the raw phone number or exposing message bodies in logs.

5. **24-Hour WhatsApp Rule**:
   - `last_user_message_at` is updated on every inbound user message. Free-form replies via `POST /api/send` are allowed only within 24 hours of `last_user_message_at`; once expired, `POST /api/send` rejects free-form text with HTTP `409` (`WINDOW_EXPIRED`) and allows only an approved template send (`mode: "template"`).

6. **Data Retention Job**:
   - Retention defaults to `30` days (`RETENTION_DAYS` env / `app_config.retention_days`).
   - Implemented both as a SQL function `purge_expired_conversations()` (compatible with `pg_cron` in Supabase) AND as a scheduled Node cron runner inside `apps/webhook` so it works identically in local/Docker/Render environments without requiring `pg_cron` extensions.

7. **Audit Logging & No-PII Guarantees**:
   - Every counsellor claim, transfer, close, private note, message send, and admin config/content mutation writes an entry to `audit_log`.
   - Application logger masks phone numbers, strips `wa_id`, and never logs message bodies or `contact_secrets`.

8. **Dashboard Deployment & Auth**:
   - Dashboard authenticates counsellors via Supabase Auth (email/password) and verifies active status in the `counselors` table.
   - Counsellors read `counselor_conversations` (a column-safe view excluding `anonymous_id` and never joining `contact_secrets`) and `messages` via Supabase RLS. Outbound WhatsApp sends go through `POST /api/send` on `apps/webhook` using the counsellor's Supabase Bearer JWT.
