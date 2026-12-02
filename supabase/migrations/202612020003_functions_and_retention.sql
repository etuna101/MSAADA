-- =============================================================================
-- Migration 0003: Operational RPCs, Daily Stats Helpers, and Retention Purge
-- =============================================================================

-- Atomically increment daily_stats counters without exposing individual data
CREATE OR REPLACE FUNCTION public.increment_daily_stat(
  stat_date date,
  new_users_delta integer DEFAULT 0,
  topic_key_viewed text DEFAULT NULL,
  referral_requests_delta integer DEFAULT 0,
  referral_completed_delta integer DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.daily_stats (date, new_users, info_views, referral_requests, referral_completed)
  VALUES (
    stat_date,
    GREATEST(new_users_delta, 0),
    CASE WHEN topic_key_viewed IS NOT NULL THEN jsonb_build_object(topic_key_viewed, 1) ELSE '{}'::jsonb END,
    GREATEST(referral_requests_delta, 0),
    GREATEST(referral_completed_delta, 0)
  )
  ON CONFLICT (date) DO UPDATE SET
    new_users = public.daily_stats.new_users + GREATEST(new_users_delta, 0),
    info_views = CASE
      WHEN topic_key_viewed IS NOT NULL THEN
        jsonb_set(
          public.daily_stats.info_views,
          ARRAY[topic_key_viewed],
          to_jsonb(COALESCE((public.daily_stats.info_views ->> topic_key_viewed)::integer, 0) + 1),
          true
        )
      ELSE public.daily_stats.info_views
    END,
    referral_requests = public.daily_stats.referral_requests + GREATEST(referral_requests_delta, 0),
    referral_completed = public.daily_stats.referral_completed + GREATEST(referral_completed_delta, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.increment_daily_stat(date, integer, text, integer, integer) FROM anon, authenticated;

-- Purge message bodies N days after a conversation is CLOSED, keeping aggregate stats intact.
CREATE OR REPLACE FUNCTION public.purge_expired_conversations(retention_days_override integer DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_retention_days integer;
  v_purged_count integer := 0;
  v_target_ids uuid[];
BEGIN
  IF retention_days_override IS NOT NULL AND retention_days_override >= 1 THEN
    v_retention_days := retention_days_override;
  ELSE
    SELECT COALESCE((value ->> 'days')::integer, 30)
    INTO v_retention_days
    FROM public.app_config
    WHERE key = 'retention_days';

    IF v_retention_days IS NULL OR v_retention_days < 1 THEN
      v_retention_days := 30;
    END IF;
  END IF;

  SELECT ARRAY_AGG(id)
  INTO v_target_ids
  FROM public.conversations
  WHERE status = 'CLOSED'
    AND closed_at IS NOT NULL
    AND closed_at < now() - make_interval(days => v_retention_days)
    AND retention_purged_at IS NULL;

  IF v_target_ids IS NULL OR array_length(v_target_ids, 1) IS NULL THEN
    RETURN 0;
  END IF;

  DELETE FROM public.messages
  WHERE conversation_id = ANY(v_target_ids);

  UPDATE public.conversations
  SET retention_purged_at = now()
  WHERE id = ANY(v_target_ids);

  GET DIAGNOSTICS v_purged_count = ROW_COUNT;

  INSERT INTO public.audit_log (actor, action, target, metadata)
  VALUES (
    'system:retention_job',
    'PURGE_EXPIRED_MESSAGES',
    'conversations',
    jsonb_build_object('purged_conversations', v_purged_count, 'retention_days', v_retention_days)
  );

  RETURN v_purged_count;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_conversations(integer) FROM anon, authenticated;
