-- =============================================================================
-- Migration 0001: MSaada Core Schema, Privacy Shield Tables, and Safe Views
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Conversation lifecycle enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'conversation_status') THEN
    CREATE TYPE public.conversation_status AS ENUM (
      'BOT',
      'WAITING_HUMAN',
      'HUMAN',
      'CLOSED',
      'OPTED_OUT'
    );
  END IF;
END
$$;

-- 1. Counselors (linked to Supabase Auth users)
CREATE TABLE IF NOT EXISTS public.counselors (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('counselor', 'coordinator', 'admin')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Conversations (no PII: identified only by HMAC anonymous_id and session_code)
CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  anonymous_id text NOT NULL UNIQUE,
  session_code text NOT NULL UNIQUE CHECK (session_code ~ '^MS-[0-9]{4}$'),
  status public.conversation_status NOT NULL DEFAULT 'BOT',
  bot_state jsonb NOT NULL DEFAULT '{"menu":"WELCOME","unknownAttempts":0}'::jsonb,
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'sw')),
  risk_flag boolean NOT NULL DEFAULT false,
  assigned_counselor uuid NULL REFERENCES public.counselors(user_id) ON DELETE SET NULL,
  handoff_requested_at timestamptz NULL,
  claimed_at timestamptz NULL,
  last_user_message_at timestamptz NULL,
  closed_at timestamptz NULL,
  retention_purged_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conversations_status_risk_handoff
  ON public.conversations (status, risk_flag DESC, handoff_requested_at ASC);
CREATE INDEX IF NOT EXISTS idx_conversations_assigned
  ON public.conversations (assigned_counselor, status);
CREATE INDEX IF NOT EXISTS idx_conversations_closed_retention
  ON public.conversations (status, closed_at)
  WHERE retention_purged_at IS NULL;

-- 3. Contact Secrets (AES-256-GCM encrypted E.164 phone number; service-role ONLY)
CREATE TABLE IF NOT EXISTS public.contact_secrets (
  conversation_id uuid PRIMARY KEY REFERENCES public.conversations(id) ON DELETE CASCADE,
  phone_ciphertext text NOT NULL,
  iv text NOT NULL,
  auth_tag text NOT NULL,
  key_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Messages (in HUMAN/WAITING_HUMAN/CLOSED modes; BOT mode never stores user free text)
CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  sender_type text NOT NULL CHECK (sender_type IN ('user', 'bot', 'counselor', 'system')),
  body text NOT NULL,
  is_private_note boolean NOT NULL DEFAULT false,
  wa_message_id text UNIQUE NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON public.messages (conversation_id, created_at ASC);

-- 5. Verified Resources (bot mental-health information topics)
CREATE TABLE IF NOT EXISTS public.verified_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_key text NOT NULL UNIQUE,
  title text NOT NULL,
  body_en text NOT NULL,
  body_sw text NOT NULL,
  source_name text NOT NULL,
  reviewed_by text NOT NULL,
  last_verified_at timestamptz NOT NULL DEFAULT now(),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0
);

-- 6. Service Directory (vetted local and national mental-health services)
CREATE TABLE IF NOT EXISTS public.service_directory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  type text NOT NULL,
  phone text NOT NULL,
  hours text NOT NULL,
  location text NOT NULL,
  last_verified_at timestamptz NOT NULL DEFAULT now(),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0
);

-- 7. App Config (admin-editable runtime configuration)
CREATE TABLE IF NOT EXISTS public.app_config (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL
);

-- 8. Audit Log (counsellor & admin actions)
CREATE TABLE IF NOT EXISTS public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor text NOT NULL,
  action text NOT NULL,
  target text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_at ON public.audit_log (at DESC);

-- 9. Daily Stats (aggregate, non-identifying analytics retained indefinitely)
CREATE TABLE IF NOT EXISTS public.daily_stats (
  date date PRIMARY KEY,
  new_users integer NOT NULL DEFAULT 0,
  info_views jsonb NOT NULL DEFAULT '{}'::jsonb,
  referral_requests integer NOT NULL DEFAULT 0,
  referral_completed integer NOT NULL DEFAULT 0,
  median_first_response_seconds integer NULL,
  median_counselor_response_seconds integer NULL
);

-- 10. Quick Replies (editable canned messages for counsellors)
CREATE TABLE IF NOT EXISTS public.quick_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 11. Column-safe Counselor Conversations View (NEVER includes anonymous_id or contact_secrets)
CREATE OR REPLACE VIEW public.counselor_conversations
WITH (security_invoker = true) AS
SELECT
  c.id,
  c.session_code,
  'User #' || substring(c.session_code FROM 4) AS display_label,
  c.status,
  c.language,
  c.risk_flag,
  c.assigned_counselor,
  cl.display_name AS assigned_counselor_name,
  c.bot_state ->> 'lastTopicKey' AS topic_key,
  c.bot_state ->> 'lastTopicTitle' AS topic_title,
  c.handoff_requested_at,
  c.claimed_at,
  c.last_user_message_at,
  c.closed_at,
  c.created_at
FROM public.conversations c
LEFT JOIN public.counselors cl ON cl.user_id = c.assigned_counselor;

-- Enable Supabase Realtime for live inbox updates
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;
