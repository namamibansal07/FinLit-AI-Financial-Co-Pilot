-- Migration: Personal AI Co-Pilot per-user rolling 24-hour quota
-- Creates public.ai_consultations and atomic claim/finalize RPCs.

CREATE TABLE IF NOT EXISTS public.ai_consultations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('pending', 'succeeded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  completed_at timestamptz NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_consultations_user_succeeded
  ON public.ai_consultations (user_id, completed_at DESC)
  WHERE status = 'succeeded';

CREATE INDEX IF NOT EXISTS idx_ai_consultations_user_pending
  ON public.ai_consultations (user_id, expires_at)
  WHERE status = 'pending';

ALTER TABLE public.ai_consultations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ai_consultations FROM PUBLIC;
REVOKE ALL ON TABLE public.ai_consultations FROM anon;
REVOKE ALL ON TABLE public.ai_consultations FROM authenticated;

CREATE OR REPLACE FUNCTION public.claim_ai_consultation_slot()
RETURNS TABLE (
  allowed boolean,
  consultation_id uuid,
  remaining_slots integer,
  retry_after_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_now timestamptz;
  v_window_start timestamptz;
  v_succeeded_count integer := 0;
  v_pending_count integer := 0;
  v_active_count integer := 0;
  v_earliest_pending_expiry timestamptz;
  v_earliest_succeeded_expiry timestamptz;
  v_consultation_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  -- Serialize concurrent quota claims for the same authenticated user.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  v_now := clock_timestamp();
  v_window_start := v_now - interval '24 hours';

  -- Reclaim expired pending reservations for this user.
  DELETE FROM public.ai_consultations
  WHERE user_id = v_user_id
    AND status = 'pending'
    AND expires_at <= v_now;

  SELECT
    COUNT(*)::integer,
    MIN(completed_at) + interval '24 hours'
  INTO v_succeeded_count, v_earliest_succeeded_expiry
  FROM public.ai_consultations
  WHERE user_id = v_user_id
    AND status = 'succeeded'
    AND completed_at > v_window_start;

  SELECT
    COUNT(*)::integer,
    MIN(expires_at)
  INTO v_pending_count, v_earliest_pending_expiry
  FROM public.ai_consultations
  WHERE user_id = v_user_id
    AND status = 'pending'
    AND expires_at > v_now;

  v_active_count := v_succeeded_count + v_pending_count;

  IF v_active_count >= 2 THEN
    RETURN QUERY
    SELECT
      false,
      NULL::uuid,
      0,
      LEAST(v_earliest_pending_expiry, v_earliest_succeeded_expiry);
    RETURN;
  END IF;

  INSERT INTO public.ai_consultations (
    user_id,
    status,
    created_at,
    expires_at,
    completed_at
  )
  VALUES (
    v_user_id,
    'pending',
    v_now,
    v_now + interval '60 seconds',
    NULL
  )
  RETURNING id INTO v_consultation_id;

  RETURN QUERY
  SELECT
    true,
    v_consultation_id,
    GREATEST(0, 2 - (v_active_count + 1)),
    NULL::timestamptz;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_ai_consultation_slot() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_ai_consultation_slot() FROM anon;
GRANT EXECUTE ON FUNCTION public.claim_ai_consultation_slot() TO authenticated;

CREATE OR REPLACE FUNCTION public.finalize_ai_consultation(
  p_consultation_id uuid,
  p_succeeded boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_consultation_id IS NULL THEN
    RETURN false;
  END IF;

  IF p_succeeded IS TRUE THEN
    UPDATE public.ai_consultations
    SET status = 'succeeded',
        completed_at = now()
    WHERE id = p_consultation_id
      AND user_id = v_user_id
      AND status = 'pending'
      AND expires_at > clock_timestamp();
  ELSE
    DELETE FROM public.ai_consultations
    WHERE id = p_consultation_id
      AND user_id = v_user_id
      AND status = 'pending';
  END IF;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_ai_consultation(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finalize_ai_consultation(uuid, boolean) FROM anon;
GRANT EXECUTE ON FUNCTION public.finalize_ai_consultation(uuid, boolean) TO authenticated;
