-- =============================================================================
-- Migration 0002: Strict Row-Level Security (RLS) Policies & Column Grants
-- =============================================================================

-- Enable RLS on ALL tables
ALTER TABLE public.counselors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verified_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_directory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quick_replies ENABLE ROW LEVEL SECURITY;

-- R7: contact_secrets MUST NEVER be readable or writable by anon or authenticated roles.
-- No RLS policies are defined on contact_secrets (default-deny), and grants are explicitly revoked.
REVOKE ALL ON TABLE public.contact_secrets FROM anon, authenticated;

-- Revoke direct anonymous access across all sensitive tables
REVOKE ALL ON TABLE public.conversations FROM anon;
REVOKE ALL ON TABLE public.messages FROM anon;
REVOKE ALL ON TABLE public.counselors FROM anon;
REVOKE ALL ON TABLE public.verified_resources FROM anon;
REVOKE ALL ON TABLE public.service_directory FROM anon;
REVOKE ALL ON TABLE public.app_config FROM anon;
REVOKE ALL ON TABLE public.audit_log FROM anon;
REVOKE ALL ON TABLE public.daily_stats FROM anon;
REVOKE ALL ON TABLE public.quick_replies FROM anon;
REVOKE ALL ON public.counselor_conversations FROM anon;

-- Column-level restriction: authenticated users can never select anonymous_id directly
REVOKE ALL ON TABLE public.conversations FROM authenticated;
GRANT SELECT (
  id,
  session_code,
  status,
  bot_state,
  language,
  risk_flag,
  assigned_counselor,
  handoff_requested_at,
  claimed_at,
  last_user_message_at,
  closed_at,
  created_at
) ON public.conversations TO authenticated;
GRANT UPDATE (
  status,
  risk_flag,
  assigned_counselor,
  claimed_at,
  closed_at
) ON public.conversations TO authenticated;
GRANT SELECT ON public.counselor_conversations TO authenticated;

-- Security-definer helper functions to avoid recursive RLS lookups on public.counselors
CREATE OR REPLACE FUNCTION public.is_active_counselor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.counselors
    WHERE user_id = auth.uid()
      AND active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.has_counselor_role(allowed_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.counselors
    WHERE user_id = auth.uid()
      AND active = true
      AND role = ANY(allowed_roles)
  );
$$;

-- --- Counselors ---
CREATE POLICY counselors_select_active
  ON public.counselors
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_active_counselor());

CREATE POLICY counselors_admin_manage
  ON public.counselors
  FOR ALL
  TO authenticated
  USING (public.has_counselor_role(ARRAY['admin']))
  WITH CHECK (public.has_counselor_role(ARRAY['admin']));

-- --- Conversations (only non-BOT, non-OPTED_OUT chats visible to active counsellors) ---
CREATE POLICY conversations_select_active_counselor
  ON public.conversations
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_counselor()
    AND status IN ('WAITING_HUMAN', 'HUMAN', 'CLOSED')
  );

CREATE POLICY conversations_update_active_counselor
  ON public.conversations
  FOR UPDATE
  TO authenticated
  USING (
    public.is_active_counselor()
    AND status IN ('WAITING_HUMAN', 'HUMAN')
  )
  WITH CHECK (
    public.is_active_counselor()
    AND status IN ('WAITING_HUMAN', 'HUMAN', 'CLOSED')
  );

-- --- Messages (only readable by active counsellors for handed-off/closed chats) ---
CREATE POLICY messages_select_active_counselor
  ON public.messages
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_counselor()
    AND EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND c.status IN ('WAITING_HUMAN', 'HUMAN', 'CLOSED')
    )
  );

-- Counsellors may insert private internal notes directly; WhatsApp outbound sends go through webhook /api/send
CREATE POLICY messages_insert_private_note
  ON public.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_counselor()
    AND direction = 'out'
    AND sender_type = 'counselor'
    AND is_private_note = true
    AND EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND c.status IN ('WAITING_HUMAN', 'HUMAN')
    )
  );

-- --- Verified Resources ---
CREATE POLICY verified_resources_select_counselor
  ON public.verified_resources
  FOR SELECT
  TO authenticated
  USING (public.is_active_counselor());

CREATE POLICY verified_resources_manage_coordinator
  ON public.verified_resources
  FOR ALL
  TO authenticated
  USING (public.has_counselor_role(ARRAY['coordinator', 'admin']))
  WITH CHECK (public.has_counselor_role(ARRAY['coordinator', 'admin']));

-- --- Service Directory ---
CREATE POLICY service_directory_select_counselor
  ON public.service_directory
  FOR SELECT
  TO authenticated
  USING (public.is_active_counselor());

CREATE POLICY service_directory_manage_coordinator
  ON public.service_directory
  FOR ALL
  TO authenticated
  USING (public.has_counselor_role(ARRAY['coordinator', 'admin']))
  WITH CHECK (public.has_counselor_role(ARRAY['coordinator', 'admin']));

-- --- Quick Replies ---
CREATE POLICY quick_replies_select_counselor
  ON public.quick_replies
  FOR SELECT
  TO authenticated
  USING (public.is_active_counselor());

CREATE POLICY quick_replies_manage_counselor
  ON public.quick_replies
  FOR ALL
  TO authenticated
  USING (public.is_active_counselor())
  WITH CHECK (public.is_active_counselor());

-- --- App Config ---
CREATE POLICY app_config_select_counselor
  ON public.app_config
  FOR SELECT
  TO authenticated
  USING (public.is_active_counselor());

CREATE POLICY app_config_manage_admin
  ON public.app_config
  FOR ALL
  TO authenticated
  USING (public.has_counselor_role(ARRAY['admin']))
  WITH CHECK (public.has_counselor_role(ARRAY['admin']));

-- --- Audit Log ---
CREATE POLICY audit_log_select_coordinator
  ON public.audit_log
  FOR SELECT
  TO authenticated
  USING (public.has_counselor_role(ARRAY['coordinator', 'admin']));

CREATE POLICY audit_log_insert_counselor
  ON public.audit_log
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_counselor() AND actor = auth.uid()::text);

-- --- Daily Stats (aggregate-only insights for coordinators/admins) ---
CREATE POLICY daily_stats_select_coordinator
  ON public.daily_stats
  FOR SELECT
  TO authenticated
  USING (public.has_counselor_role(ARRAY['coordinator', 'admin']));
