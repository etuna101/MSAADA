-- =============================================================================
-- Migration 0004: Idempotent Webhook Deduplication Table (No PII / No Bodies)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.processed_webhooks (
  wa_message_id text PRIMARY KEY,
  processed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.processed_webhooks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.processed_webhooks FROM anon, authenticated;
