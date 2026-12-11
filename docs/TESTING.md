# MSaada Testing & Requirements Traceability (R1–R9)

## Automated Test Suite

Run all workspace unit, integration, and RLS checks:

```bash
npm test
```

Run live Supabase RLS tests against a real Supabase dev project (after seeding):

```bash
TEST_RUN_LIVE_RLS=1 npm run test:rls
```

### What Automated Tests Cover

- **Unit (`packages/shared`)**:
  - `detectRiskKeywords`: English, Kiswahili, Sheng, and admin-configured keywords; non-matching normal stress queries.
  - `formatLastVerifiedDate` & `formatVerifiedResourceReply`: DD MMM YYYY formatting, ~900-char 2-chunk splitting, mandatory R8 disclaimer.
- **Unit & Integration (`apps/webhook`)**:
  - `verifyMetaSignature`: valid HMAC-SHA256 signature, missing header, wrong length, tampered payload.
  - `computeAnonymousId`: E.164 normalization and deterministic HMAC-SHA256 hashing.
  - `encryptPhone` / `decryptPhone`: AES-256-GCM random 12-byte IV round-trip and ciphertext/auth-tag tamper detection.
  - `webhook.test.ts`: `GET /webhook` challenge, `POST /webhook` 401 on bad signature, idempotent `wa_message_id` deduplication, 2-message path to info topics, BOT-mode free-text non-storage, unknown input 2-failure fallback, confidentiality notice before handoff, R9 risk escalation, `0`/`MENU` confirmation in human mode, `STOP` deleting `contact_secrets`.
  - `send.test.ts`: JWT auth + active counsellor enforcement, server-only decryption without phone exposure in HTTP response/logs, 24-hour WhatsApp window enforcement + template fallback, close-chat WhatsApp notice + audit logging.
  - `app.test.ts`: Helmet security headers, CORS origin lock, and 30-day retention purge preserving `daily_stats`.
- **Dashboard (`apps/dashboard`)**:
  - `queue.test.ts`: Priority (`risk_flag`) sorting first and `Waiting` / `My chats` / `Closed` filtering.
  - `time.test.ts`: 24-hour window countdown, 10m warning / 15m overdue SLA timers, 90-day stale-content badge.
- **RLS & Schema (`supabase/tests/rls.test.ts`)**:
  - Confirms RLS enabled on every table, zero policies and revoked grants on `contact_secrets`, `anon` blocked across all tables, `counselor_conversations` view excludes `anonymous_id` and `contact_secrets`.

---

## Manual Verification Checklist (R1–R9)

| Req    | Requirement Summary                                               | Verification Step                                                                                                                                | Pass Criteria                                                                                                                  |
| ------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| **R1** | Accessible, mobile-friendly WhatsApp & dashboard experience       | Open dashboard on mobile viewport (`375px`) and desktop (`1280px`); tab through buttons & composer.                                              | Single-column mobile navigation works; visible focus rings; dark theme maintains contrast; every status shows icon + text.     |
| **R2** | Verified, dated mental-health info & vetted directory             | Run `npm run simulate`, choose **Information -> Exam stress**, then **Find a service**.                                                          | Each info reply includes `Last verified: {date}`; directory lists campus unit first with hours and verification date.          |
| **R3** | Counsellors never see phone numbers                               | Inspect `counselor_conversations` in Supabase Studio, network responses in DevTools, and webhook logs.                                           | Only `User #4092` / `MS-4092` appears; zero phone numbers or `anonymous_id` in browser network tab or logs.                    |
| **R4** | Fast bot first reply (<= 10 seconds)                              | Send `"Hi"` via WhatsApp test number or `npm run simulate`.                                                                                      | `POST /webhook` returns `200` immediately and bot welcome reply arrives within 10s.                                            |
| **R5** | Reach info menu in <= 2 messages                                  | Send `"Hi"` -> tap **Continue** (or reply `"info"`).                                                                                             | New user reaches main/info menu in <= 2 messages; works on older phones via `1`/`2`/`3`/`0`/`MENU` and keywords.               |
| **R6** | Explicit consent & confidentiality notice before human handoff    | Tap **Talk to someone** in bot menu.                                                                                                             | Confidentiality notice appears _before_ `[Yes, connect me]` `[No, go back]`; `STOP` deletes `contact_secrets`.                 |
| **R7** | Strict RLS & encryption at rest                                   | Sign in as counsellor and attempt `supabase.from('contact_secrets').select('*')` in browser console; check `contact_secrets` rows in SQL Editor. | Counsellor receives permission denied; DB stores only `iv`, `auth_tag`, and `phone_ciphertext`; `anon` sees nothing.           |
| **R8** | Mandatory non-emergency disclaimer + helpline on all info replies | Trigger every topic in `verified_resources` and **Find a service**.                                                                              | Every reply ends with `"This is not an emergency service... call the national helpline: {NATIONAL_HELPLINE}."`                 |
| **R9** | Risk escalation & 15-minute Priority timer                        | Send `"I feel hopeless and want to die"` via simulator or WhatsApp.                                                                              | Bot replies calmly with helpline + human offer; dashboard sorts chat to top with red `Priority` badge and 15-minute SLA timer. |
