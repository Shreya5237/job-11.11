-- ============================================================================
-- Reconcile pre-existing tables (`resumes`, `application_events`,
-- `notification_preferences`) on an existing Supabase project.
-- Safe and idempotent.
-- ============================================================================

-- 1. Reconcile public.resumes
ALTER TABLE public.resumes
  ADD COLUMN IF NOT EXISTS file_type TEXT,
  ADD COLUMN IF NOT EXISTS storage_path TEXT,
  ADD COLUMN IF NOT EXISTS raw_text TEXT;

DO $$
BEGIN
  ALTER TABLE public.resumes ALTER COLUMN version_name DROP NOT NULL;
  ALTER TABLE public.resumes ALTER COLUMN file_hash DROP NOT NULL;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- 2. Reconcile public.application_events (drop legacy NOT NULL & legacy FK to `applications`)
ALTER TABLE public.application_events
  ADD COLUMN IF NOT EXISTS discovered_job_id UUID REFERENCES public.discovered_jobs(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  ALTER TABLE public.application_events ALTER COLUMN application_id DROP NOT NULL;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

ALTER TABLE public.application_events
  DROP CONSTRAINT IF EXISTS application_events_application_id_fkey;

ALTER TABLE public.application_events
  ADD CONSTRAINT application_events_application_id_fkey
  FOREIGN KEY (application_id) REFERENCES public.job_applications(id) ON DELETE CASCADE;

-- 3. Reconcile public.notification_preferences
ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS high_match_job BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS application_submitted BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS application_failed BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS daily_limit_reached BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS linkedin_session_unavailable BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS extension_disconnected BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS approval_required BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS verified_response BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS interview_scheduled BOOLEAN NOT NULL DEFAULT true;

-- 4. Update storage bucket allowed_mime_types to also permit text/plain
UPDATE storage.buckets
   SET allowed_mime_types = ARRAY[
     'application/pdf',
     'application/msword',
     'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
     'text/plain'
   ]
 WHERE id = 'resumes';

-- 5. Update agent_settings default model identifier to active Nemotron 3.5 model
ALTER TABLE public.agent_settings
  ALTER COLUMN model_identifier SET DEFAULT 'nvidia/nemotron-3.5-lightning-30b-a3b';

-- 6. Backfill public.users and initial profile rows for any pre-existing auth.users
INSERT INTO public.users (id, email)
SELECT id, COALESCE(email, '') FROM auth.users
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.user_profiles (user_id, email, full_name)
SELECT id, COALESCE(email, ''), COALESCE(raw_user_meta_data->>'full_name', '') FROM auth.users
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.user_preferences (user_id)
SELECT id FROM auth.users
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.user_settings (user_id)
SELECT id FROM auth.users
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.agent_settings (user_id)
SELECT id FROM auth.users
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.notification_preferences (user_id)
SELECT id FROM auth.users
ON CONFLICT (user_id) DO NOTHING;
