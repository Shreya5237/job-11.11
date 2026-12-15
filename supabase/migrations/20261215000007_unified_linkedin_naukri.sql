-- ============================================================================
-- Migration 000007: Unified Hybrid Agent (LinkedIn + Naukri)
-- Preserves all existing tables & user data; adds additive columns/tables
-- for PortalAgent sessions, canonical cross-portal duplicate detection,
-- approval content hashing, unified statuses, and safe quota reservations.
-- ============================================================================

-- 1. Connected Portals / Agent Sessions (LinkedIn, Naukri, future portals)
CREATE TABLE IF NOT EXISTS public.portal_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  portal TEXT NOT NULL CHECK (portal IN ('linkedin', 'naukri')),
  connection_status TEXT NOT NULL DEFAULT 'disconnected' CHECK (
    connection_status IN ('connected', 'disconnected', 'session_expired', 'needs_attention')
  ),
  capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
  policy_restrictions TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  current_operation TEXT,
  manual_intervention_required BOOLEAN NOT NULL DEFAULT false,
  last_error TEXT,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, portal)
);

ALTER TABLE public.portal_connections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owner full access" ON public.portal_connections;
CREATE POLICY "Owner full access" ON public.portal_connections
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_portal_connections_updated_at ON public.portal_connections;
CREATE TRIGGER trg_portal_connections_updated_at
  BEFORE UPDATE ON public.portal_connections
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Extend discovered_jobs with application_type, expires_at, canonical_key
ALTER TABLE public.discovered_jobs
  ADD COLUMN IF NOT EXISTS application_type TEXT NOT NULL DEFAULT 'browser_assisted'
    CHECK (application_type IN ('native', 'external_ats', 'email', 'browser_assisted', 'manual')),
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS canonical_key TEXT;

CREATE INDEX IF NOT EXISTS idx_discovered_jobs_canonical
  ON public.discovered_jobs(user_id, canonical_key);

-- 3. Extend resumes with target_job_id, user_approved, version_identifier
ALTER TABLE public.resumes
  ADD COLUMN IF NOT EXISTS target_job_id UUID REFERENCES public.discovered_jobs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS user_approved BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS version_identifier TEXT;

-- 4. Extend prepared_applications with content_hash, model_metadata, SUBMITTING & BLOCKED statuses
ALTER TABLE public.prepared_applications
  ADD COLUMN IF NOT EXISTS content_hash TEXT,
  ADD COLUMN IF NOT EXISTS model_identifier TEXT,
  ADD COLUMN IF NOT EXISTS generation_metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.prepared_applications
  DROP CONSTRAINT IF EXISTS prepared_applications_pipeline_status_check;

ALTER TABLE public.prepared_applications
  ADD CONSTRAINT prepared_applications_pipeline_status_check CHECK (
    pipeline_status IN (
      'DISCOVERED',
      'QUALIFIED',
      'PREPARING',
      'PENDING_APPROVAL',
      'READY_TO_SUBMIT',
      'SUBMITTING',
      'SUBMITTED',
      'MANUAL_HANDOFF',
      'FAILED',
      'BLOCKED',
      'REJECTED',
      'DUPLICATE'
    )
  );

-- 5. Daily Quota Reservations (atomic reserve / release / reconcile across portals)
CREATE TABLE IF NOT EXISTS public.daily_quota_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  discovered_job_id UUID NOT NULL REFERENCES public.discovered_jobs(id) ON DELETE CASCADE,
  usage_date DATE NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'committed', 'released', 'uncertain')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, discovered_job_id)
);

ALTER TABLE public.daily_quota_reservations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owner full access" ON public.daily_quota_reservations;
CREATE POLICY "Owner full access" ON public.daily_quota_reservations
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_daily_quota_reservations_updated_at ON public.daily_quota_reservations;
CREATE TRIGGER trg_daily_quota_reservations_updated_at
  BEFORE UPDATE ON public.daily_quota_reservations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Atomic quota reservation RPC (combined 20/day across LinkedIn, Naukri, and all portals)
CREATE OR REPLACE FUNCTION public.reserve_daily_quota_slot(
  p_user_id UUID,
  p_discovered_job_id UUID,
  p_timezone TEXT DEFAULT 'Asia/Kolkata'
)
RETURNS JSONB AS $$
DECLARE
  v_tz TEXT;
  v_date DATE;
  v_limit INTEGER;
  v_committed INTEGER;
  v_reserved INTEGER;
  v_res_id UUID;
BEGIN
  IF auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text));

  v_tz := COALESCE(NULLIF(trim(p_timezone), ''), 'Asia/Kolkata');
  v_date := public.get_local_calendar_date(v_tz);

  SELECT LEAST(COALESCE(daily_limit, 20), 20) INTO v_limit
    FROM public.agent_settings WHERE user_id = p_user_id;
  v_limit := COALESCE(v_limit, 20);

  SELECT COALESCE(submitted_count, 0) INTO v_committed
    FROM public.daily_application_usage
   WHERE user_id = p_user_id AND usage_date = v_date;

  SELECT count(*) INTO v_reserved
    FROM public.daily_quota_reservations
   WHERE user_id = p_user_id AND usage_date = v_date AND status IN ('reserved', 'uncertain');

  IF (COALESCE(v_committed, 0) + COALESCE(v_reserved, 0)) >= v_limit THEN
    RETURN jsonb_build_object('reserved', false, 'reason', 'quota_exhausted', 'limit', v_limit);
  END IF;

  INSERT INTO public.daily_quota_reservations (user_id, discovered_job_id, usage_date, timezone, status)
  VALUES (p_user_id, p_discovered_job_id, v_date, v_tz, 'reserved')
  ON CONFLICT (user_id, discovered_job_id) DO UPDATE SET status = 'reserved', usage_date = v_date
  RETURNING id INTO v_res_id;

  RETURN jsonb_build_object('reserved', true, 'reservationId', v_res_id, 'usageDate', v_date::text);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
