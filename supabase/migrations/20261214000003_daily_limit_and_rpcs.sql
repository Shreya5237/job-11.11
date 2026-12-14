-- ============================================================================
-- Atomic Daily Application Limit (20/day, Midnight-to-Midnight) & Dashboard RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_local_calendar_date(p_timezone TEXT DEFAULT 'Asia/Kolkata')
RETURNS DATE AS $$
DECLARE
  v_tz TEXT;
BEGIN
  v_tz := COALESCE(NULLIF(trim(p_timezone), ''), 'Asia/Kolkata');
  RETURN (now() AT TIME ZONE v_tz)::date;
EXCEPTION WHEN OTHERS THEN
  RETURN (now() AT TIME ZONE 'Asia/Kolkata')::date;
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION public.get_next_midnight_utc(p_timezone TEXT DEFAULT 'Asia/Kolkata')
RETURNS TIMESTAMPTZ AS $$
DECLARE
  v_tz TEXT;
  v_next_local TIMESTAMP;
BEGIN
  v_tz := COALESCE(NULLIF(trim(p_timezone), ''), 'Asia/Kolkata');
  v_next_local := ((now() AT TIME ZONE v_tz)::date + 1)::timestamp;
  RETURN v_next_local AT TIME ZONE v_tz;
EXCEPTION WHEN OTHERS THEN
  v_next_local := ((now() AT TIME ZONE 'Asia/Kolkata')::date + 1)::timestamp;
  RETURN v_next_local AT TIME ZONE 'Asia/Kolkata';
END;
$$ LANGUAGE plpgsql STABLE;

-- Read current daily usage status without incrementing
CREATE OR REPLACE FUNCTION public.get_daily_usage_status(
  p_user_id UUID,
  p_timezone TEXT DEFAULT 'Asia/Kolkata'
)
RETURNS JSONB AS $$
DECLARE
  v_tz TEXT;
  v_date DATE;
  v_usage public.daily_application_usage;
  v_configured_limit INTEGER;
  v_effective_limit INTEGER;
  v_next_reset TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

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

  SELECT *
    INTO v_usage
    FROM public.daily_application_usage
   WHERE user_id = p_user_id AND usage_date = v_date;

  RETURN jsonb_build_object(
    'userId', p_user_id,
    'usageDate', v_date::text,
    'timezone', v_tz,
    'submittedCount', COALESCE(v_usage.submitted_count, 0),
    'dailyLimit', v_effective_limit,
    'nextResetAt', v_next_reset
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Atomic transaction for recording a CONFIRMED successful application submission.
-- Uses pg_advisory_xact_lock + row locking to guarantee concurrent requests never exceed 20.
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

  -- Serialize concurrent submission attempts for this user within this transaction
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

  -- Ensure today's usage row exists, then lock it FOR UPDATE
  INSERT INTO public.daily_application_usage (user_id, usage_date, timezone, submitted_count, daily_limit)
  VALUES (p_user_id, v_date, v_tz, 0, v_effective_limit)
  ON CONFLICT (user_id, usage_date) DO NOTHING;

  SELECT *
    INTO v_usage
    FROM public.daily_application_usage
   WHERE user_id = p_user_id AND usage_date = v_date
   FOR UPDATE;

  -- Check daily limit
  IF v_usage.submitted_count >= v_effective_limit THEN
    RETURN jsonb_build_object(
      'accepted', false,
      'reason', 'daily_limit_reached',
      'usage', jsonb_build_object(
        'id', v_usage.id,
        'userId', p_user_id,
        'usageDate', v_date::text,
        'timezone', v_tz,
        'submittedCount', v_usage.submitted_count,
        'dailyLimit', v_effective_limit,
        'nextResetAt', v_next_reset
      )
    );
  END IF;

  -- Fetch discovered job
  SELECT *
    INTO v_job
    FROM public.discovered_jobs
   WHERE id = p_discovered_job_id AND user_id = p_user_id;

  IF v_job.id IS NULL THEN
    RETURN jsonb_build_object(
      'accepted', false,
      'reason', 'validation_error',
      'usage', jsonb_build_object(
        'id', v_usage.id,
        'userId', p_user_id,
        'usageDate', v_date::text,
        'timezone', v_tz,
        'submittedCount', v_usage.submitted_count,
        'dailyLimit', v_effective_limit,
        'nextResetAt', v_next_reset
      )
    );
  END IF;

  -- Duplicate check (by discovered_job_id or external_job_id)
  SELECT id
    INTO v_existing_app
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
        'id', v_usage.id,
        'userId', p_user_id,
        'usageDate', v_date::text,
        'timezone', v_tz,
        'submittedCount', v_usage.submitted_count,
        'dailyLimit', v_effective_limit,
        'nextResetAt', v_next_reset
      )
    );
  END IF;

  SELECT match_score
    INTO v_match_score
    FROM public.job_match_results
   WHERE discovered_job_id = p_discovered_job_id AND user_id = p_user_id;

  INSERT INTO public.job_applications (
    user_id, discovered_job_id, resume_id, external_job_id,
    job_title, company, location, employment_type,
    match_score, status, linkedin_url, applied_at
  )
  VALUES (
    p_user_id, p_discovered_job_id, p_resume_id, v_job.external_job_id,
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
    jsonb_build_object('externalJobId', v_job.external_job_id, 'usageDate', v_date::text, 'count', v_usage.submitted_count)
  );

  RETURN jsonb_build_object(
    'accepted', true,
    'application', row_to_json(v_app),
    'usage', jsonb_build_object(
      'id', v_usage.id,
      'userId', p_user_id,
      'usageDate', v_date::text,
      'timezone', v_tz,
      'submittedCount', v_usage.submitted_count,
      'dailyLimit', v_effective_limit,
      'nextResetAt', v_next_reset
    )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Dashboard KPIs RPC (pure database counts, zero hardcoded statistics)
CREATE OR REPLACE FUNCTION public.get_dashboard_kpis(
  p_user_id UUID,
  p_timezone TEXT DEFAULT 'Asia/Kolkata'
)
RETURNS JSONB AS $$
DECLARE
  v_discovered INTEGER;
  v_matched INTEGER;
  v_submitted INTEGER;
  v_responses INTEGER;
  v_interviews INTEGER;
  v_usage JSONB;
  v_remaining INTEGER;
BEGIN
  IF auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT count(*) INTO v_discovered FROM public.discovered_jobs WHERE user_id = p_user_id;
  SELECT count(*) INTO v_matched FROM public.job_match_results WHERE user_id = p_user_id AND match_score >= 60;
  SELECT count(*) INTO v_submitted FROM public.job_applications WHERE user_id = p_user_id AND status NOT IN ('Discovered', 'Evaluated', 'Awaiting Approval', 'Failed');
  SELECT count(*) INTO v_responses FROM public.application_responses WHERE user_id = p_user_id;
  SELECT count(*) INTO v_interviews FROM public.job_applications WHERE user_id = p_user_id AND status = 'Interview';

  v_usage := public.get_daily_usage_status(p_user_id, p_timezone);
  v_remaining := GREATEST(0, (v_usage->>'dailyLimit')::int - (v_usage->>'submittedCount')::int);

  RETURN jsonb_build_object(
    'totalJobsDiscovered', v_discovered,
    'jobsMatched', v_matched,
    'applicationsSubmitted', v_submitted,
    'applicationsRemaining', v_remaining,
    'responsesReceived', v_responses,
    'interviewsScheduled', v_interviews
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
