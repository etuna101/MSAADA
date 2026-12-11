# Meta WhatsApp Cloud API Setup Guide

Follow these steps to connect MSaada to the official Meta WhatsApp Cloud API.

## 1. Create a Meta Developer App & WhatsApp Business Account (WABA)

1. Go to [Meta for Developers](https://developers.facebook.com/) and sign in.
2. Click **My Apps** -> **Create App**.
3. Choose **Other** -> **Business** app type. Name it `MSaada` and link it to your organisation's Meta Business Portfolio.
4. From the App Dashboard, find **WhatsApp** and click **Set up**.
5. Meta provisions a **Test WhatsApp Business Phone Number** and a temporary 24-hour token under **WhatsApp -> API Setup**. Note the **Phone number ID** (`WHATSAPP_PHONE_NUMBER_ID`).

## 2. Add Test Recipient Numbers

While using the Meta test number:

1. Under **WhatsApp -> API Setup -> To**, click **Manage phone number list**.
2. Add up to 5 real WhatsApp numbers (e.g. your test phone and DeKUT team phones) and verify each via OTP.

## 3. Configure Webhook URL & Verify Token

### Local testing with ngrok

1. Start MSaada locally: `npm run dev` (webhook listens on `http://localhost:3001`).
2. Start a secure HTTPS tunnel:
   ```bash
   ngrok http 3001
   ```
3. Copy the HTTPS URL (e.g. `https://abc123.ngrok-free.app`).

### Meta Webhook Registration

1. In Meta App Dashboard, go to **WhatsApp -> Configuration -> Webhook** -> **Edit**.
2. **Callback URL**: `https://<your-domain-or-ngrok>/webhook`
3. **Verify token**: exact value of `WHATSAPP_VERIFY_TOKEN` in your `.env`.
4. Click **Verify and save** (`GET /webhook` handles the challenge automatically).
5. Click **Manage** next to Webhook fields and **Subscribe** to **`messages`**.

## 4. Copy App Secret (Webhook Signature Verification)

1. Go to **App Settings -> Basic**.
2. Reveal **App Secret** and set it as `WHATSAPP_APP_SECRET`.
3. Every `POST /webhook` request is verified against `X-Hub-Signature-256` using `WHATSAPP_APP_SECRET`.

## 5. Generate a Permanent System User Access Token

Temporary tokens expire in 24 hours. Before staging or production:

1. Open **Meta Business Settings** (`business.facebook.com/settings`).
2. Go to **Users -> System Users** -> **Add** (name: `msaada-bot-system-user`, role: **Admin**).
3. Click **Assign Assets** -> **Apps** -> select your `MSaada` app and enable **Full control**.
4. Click **Assign Assets** -> **WhatsApp Accounts** -> select your WABA and enable **Full control**.
5. Click **Generate New Token**, select the `MSaada` app, set expiration to **Never**, and grant:
   - `whatsapp_business_messaging`
   - `whatsapp_business_management`
6. Save the generated token into `WHATSAPP_TOKEN`.

## 6. Create the 24-Hour Re-engagement Template

If a counsellor needs to message a user more than 24 hours after their last message:

1. Go to **WhatsApp Manager -> Message Templates -> Create Template**.
2. Category: **Utility**, Name: `msaada_counselor_followup`, Language: **English**.
3. Body example:
   `Hello from MSaada (ref {{1}}). A counsellor has left a follow-up for you. Reply to this message to reopen our 24-hour chat window, or send STOP to opt out.`
4. Submit for approval and set `WHATSAPP_TEMPLATE_REENGAGE_NAME=msaada_counselor_followup`.

## 7. Business Verification & Display Name (Before Public Launch)

1. Complete **Business Verification** in Meta Business Security Center (registration documents for DeKUT / sponsoring partner).
2. Add your dedicated production SIM/landline number to the WABA, set the approved display name (`MSaada`), and verify via SMS/voice OTP.
3. Update `WHATSAPP_PHONE_NUMBER_ID` and switch the app mode to **Live**.

## 8. Required Environment Variables

| Variable                    | Where Used                                 | Description                                                       |
| --------------------------- | ------------------------------------------ | ----------------------------------------------------------------- |
| `WHATSAPP_TOKEN`            | `apps/webhook`                             | Permanent System User Cloud API token                             |
| `WHATSAPP_PHONE_NUMBER_ID`  | `apps/webhook`                             | Meta Phone Number ID                                              |
| `WHATSAPP_VERIFY_TOKEN`     | `apps/webhook`                             | Secret token entered in Meta webhook config                       |
| `WHATSAPP_APP_SECRET`       | `apps/webhook`                             | Meta App Secret for `X-Hub-Signature-256`                         |
| `PHONE_HASH_SECRET`         | `apps/webhook`                             | Secret (>=32 bytes) for HMAC-SHA256 `anonymous_id`                |
| `PHONE_ENC_KEY`             | `apps/webhook`                             | 64-hex-char (32-byte) AES-256-GCM key                             |
| `SUPABASE_URL`              | `apps/webhook`, `apps/dashboard` (`VITE_`) | Supabase project URL                                              |
| `SUPABASE_ANON_KEY`         | `apps/dashboard` (`VITE_`)                 | Public Supabase anon key                                          |
| `SUPABASE_SERVICE_ROLE_KEY` | `apps/webhook` ONLY                        | Privileged service key (never expose to browser)                  |
| `DASHBOARD_ORIGIN`          | `apps/webhook`                             | Allowed CORS origin (e.g. `https://msaada.vercel.app`)            |
| `RETENTION_DAYS`            | `apps/webhook`                             | Days after `CLOSED` before deleting message bodies (default `30`) |
