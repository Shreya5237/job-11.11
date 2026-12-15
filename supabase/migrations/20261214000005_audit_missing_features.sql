-- ============================================================================
-- Migration 000005: Multi-platform discovery, shortlist/save, notes/follow-up,
-- notice period, automation scheduler & execution history, extra notifications.
-- Strictly additive & idempotent; preserves all existing user data.
-- ============================================================================

-- 1. Notice period on user_profiles
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS notice_period_days INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS notice_period_label TEXT DEFAULT 'Immediate';

-- 2. Expand discovered_jobs for multi-platform, freshness, save/shortlist
ALTER TABLE public.discovered_jobs
  DROP CONSTRAINT IF EXISTS discovered_jobs_platform_check;

ALTER TABLE public.discovered_jobs
  ADD CONSTRAINT discovered_jobs_platform_check
  CHECK (platform IN ('linkedin', 'naukri', 'indeed', 'career_page', 'other'));

ALTER TABLE public.discovered_jobs
  ADD COLUMN IF NOT EXISTS posted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_saved BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_shortlisted BOOLEAN NOT NULL DEFAULT false;

-- 3. Expand job_applications with platform source, notes, follow_up_date
ALTER TABLE public.job_applications
  ADD COLUMN IF NOT EXISTS platform TEXT NOT NULL DEFAULT 'linkedin',
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS follow_up_date TIMESTAMPTZ;

-- 4. Automation schedules & execution history
CREATE TABLE IF NOT EXISTS public.automation_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT false,
  cadence TEXT NOT NULL DEFAULT 'daily' CHECK (cadence IN ('daily', 'weekdays', 'manual')),
  run_time_local TEXT NOT NULL DEFAULT '09:00',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  location_filters TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  min_match_score INTEGER NOT NULL DEFAULT 70 CHECK (min_match_score BETWEEN 0 AND 100),
  max_daily_limit INTEGER NOT NULL DEFAULT 20 CHECK (max_daily_limit BETWEEN 1 AND 20),
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.automation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  schedule_id UUID REFERENCES public.automation_schedules(id) ON DELETE SET NULL,
  trigger_type TEXT NOT NULL DEFAULT 'manual' CHECK (trigger_type IN ('scheduled', 'manual')),
  status TEXT NOT NULL CHECK (status IN ('completed', 'paused', 'failed', 'blocked')),
  jobs_processed INTEGER NOT NULL DEFAULT 0,
  matches_found INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_automation_runs_user_started
  ON public.automation_runs(user_id, started_at DESC);

ALTER TABLE public.automation_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owner full access" ON public.automation_schedules;
CREATE POLICY "Owner full access" ON public.automation_schedules
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Owner full access" ON public.automation_runs;
CREATE POLICY "Owner full access" ON public.automation_runs
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_automation_schedules_updated_at ON public.automation_schedules;
CREATE TRIGGER trg_automation_schedules_updated_at
  BEFORE UPDATE ON public.automation_schedules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Expand notifications for follow-up reminders & daily summaries
ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_type_check;

ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check
  CHECK (type IN (
    'high_match_job', 'application_submitted', 'application_failed',
    'daily_limit_reached', 'linkedin_session_unavailable', 'extension_disconnected',
    'approval_required', 'verified_response', 'interview_scheduled',
    'follow_up_reminder', 'daily_summary'
  ));

ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS follow_up_reminder BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS daily_summary BOOLEAN NOT NULL DEFAULT true;

-- 6. Update submit_job_application_atomic to preserve v_job.platform as source
CREATE OR REPLACE FUNCTION public.submit_job_application_atomic(
  p_user_id UUID,
  p_discovered_job_id UUID,
  p_resume_id UUID DEFAULT NULL,
  p_timezone TEXT DEFAULT 'Asia/Kolkata'
)
RETURNS JSONB AS $$
DECLARE
  v_tz TEXT;
  v_date DATE;
  v_next_reset TIMESTAMPTZ;
  v_configured_limit INTEGER;
  v_effective_limit INTEGER;
  v_usage public.daily_application_usage;
  v_job public.discovered_jobs;
  v_match_score INTEGER;
  v_existing_app UUID;
  v_app public.job_applications;
BEGIN
  IF auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_user_id::text));

  SELECT COALESCE(NULLIF(trim(p_timezone), ''), timezone, 'Asia/Kolkata')
    INTO v_tz
    FROM public.user_profiles
   WHERE user_id = p_user_id;

  v_tz := COALESCE(v_tz, 'Asia/Kolkata');
  v_date := public.get_local_calendar_date(v_tz);
  v_next_reset := public.get_next_midnight_utc(v_tz);

  SELECT COALESCE(daily_limit, 20)
    INTO v_configured_limit
    FROM public.agent_settings
   WHERE user_id = p_user_id;

  v_effective_limit := LEAST(COALESCE(v_configured_limit, 20), 20);

  INSERT INTO public.daily_application_usage (user_id, usage_date, timezone, submitted_count, daily_limit)
  VALUES (p_user_id, v_date, v_tz, 0, v_effective_limit)
  ON CONFLICT (user_id, usage_date) DO NOTHING;

  SELECT *
    INTO v_usage
    FROM public.daily_application_usage
   WHERE user_id = p_user_id AND usage_date = v_date
   FOR UPDATE;

  IF v_usage.submitted_count >= v_effective_limit THEN
    RETURN jsonb_build_object(
      'accepted', false,
      'reason', 'daily_limit_reached',
      'usage', jsonb_build_object(
        'id', v_usage.id, 'userId', p_user_id, 'usageDate', v_date::text,
        'timezone', v_tz, 'submittedCount', v_usage.submitted_count,
        'dailyLimit', v_effective_limit, 'nextResetAt', v_next_reset
      )
    );
  END IF;

  SELECT * INTO v_job
    FROM public.discovered_jobs
   WHERE id = p_discovered_job_id AND user_id = p_user_id;

  IF v_job.id IS NULL THEN
    RETURN jsonb_build_object(
      'accepted', false,
      'reason', 'validation_error',
      'usage', jsonb_build_object(
        'id', v_usage.id, 'userId', p_user_id, 'usageDate', v_date::text,
        'timezone', v_tz, 'submittedCount', v_usage.submitted_count,
        'dailyLimit', v_effective_limit, 'nextResetAt', v_next_reset
      )
    );
  END IF;

  SELECT id INTO v_existing_app
    FROM public.job_applications
   WHERE user_id = p_user_id
     AND (discovered_job_id = p_discovered_job_id OR external_job_id = v_job.external_job_id)
     AND status NOT IN ('Failed', 'Withdrawn')
   LIMIT 1;

  IF v_existing_app IS NOT NULL THEN
    RETURN jsonb_build_object(
      'accepted', false,
      'reason', 'duplicate_application',
      'usage', jsonb_build_object(
        'id', v_usage.id, 'userId', p_user_id, 'usageDate', v_date::text,
        'timezone', v_tz, 'submittedCount', v_usage.submitted_count,
        'dailyLimit', v_effective_limit, 'nextResetAt', v_next_reset
      )
    );
  END IF;

  SELECT match_score INTO v_match_score
    FROM public.job_match_results
   WHERE discovered_job_id = p_discovered_job_id AND user_id = p_user_id;

  INSERT INTO public.job_applications (
    user_id, discovered_job_id, resume_id, external_job_id, platform,
    job_title, company, location, employment_type,
    match_score, status, linkedin_url, applied_at
  )
  VALUES (
    p_user_id, p_discovered_job_id, p_resume_id, v_job.external_job_id, COALESCE(v_job.platform, 'linkedin'),
    v_job.title, v_job.company, v_job.location, v_job.employment_type,
    v_match_score, 'Applied', v_job.job_url, now()
  )
  RETURNING * INTO v_app;

  UPDATE public.daily_application_usage
     SET submitted_count = submitted_count + 1,
         timezone = v_tz,
         daily_limit = v_effective_limit
   WHERE id = v_usage.id
  RETURNING * INTO v_usage;

  INSERT INTO public.application_events (user_id, application_id, discovered_job_id, event_type, title, description)
  VALUES (
    p_user_id, v_app.id, p_discovered_job_id,
    'application_submitted',
    'Application submitted to ' || v_job.company,
    v_job.title || ' (' || COALESCE(v_job.location, 'Remote/Unspecified') || ')'
  );

  INSERT INTO public.notifications (user_id, type, title, message, action_url)
  VALUES (
    p_user_id,
    'application_submitted',
    'Application Submitted',
    'Applied to ' || v_job.title || ' at ' || v_job.company || '.',
    '/applications'
  );

  IF v_usage.submitted_count >= v_effective_limit THEN
    INSERT INTO public.notifications (user_id, type, title, message, action_url)
    VALUES (
      p_user_id,
      'daily_limit_reached',
      'Daily Application Limit Reached',
      'You have reached today''s maximum of ' || v_effective_limit || ' applications. Submissions resume at midnight.',
      '/dashboard'
    );
  END IF;

  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, metadata)
  VALUES (
    p_user_id,
    'application_submitted',
    'job_applications',
    v_app.id::text,
    jsonb_build_object('platform', v_job.platform, 'externalJobId', v_job.external_job_id, 'usageDate', v_date::text, 'count', v_usage.submitted_count)
  );

  RETURN jsonb_build_object(
    'accepted', true,
    'application', row_to_json(v_app),
    'usage', jsonb_build_object(
      'id', v_usage.id, 'userId', p_user_id, 'usageDate', v_date::text,
      'timezone', v_tz, 'submittedCount', v_usage.submitted_count,
      'dailyLimit', v_effective_limit, 'nextResetAt', v_next_reset
    )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
