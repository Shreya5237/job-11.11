-- ============================================================================
-- Migration 000006: Hybrid Autonomous Job Application Agent
-- Adds Approval Center (`prepared_applications`), Authorized ATS Connectors
-- (`ats_integrations`), Gmail OAuth metadata (`oauth_email_connections`),
-- and immutable `submission_audit_logs` with strict Supabase RLS.
-- ============================================================================

-- 1. Prepared Applications (Approval Center & Pipeline Tracking)
CREATE TABLE IF NOT EXISTS public.prepared_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  discovered_job_id UUID NOT NULL REFERENCES public.discovered_jobs(id) ON DELETE CASCADE,
  resume_id UUID REFERENCES public.resumes(id) ON DELETE SET NULL,
  submission_method TEXT NOT NULL CHECK (
    submission_method IN ('ats_api', 'email', 'browser_assisted', 'manual_handoff')
  ),
  policy_decision TEXT NOT NULL CHECK (
    policy_decision IN (
      'API_SUBMISSION_ALLOWED',
      'EMAIL_APPROVAL_REQUIRED',
      'BROWSER_ASSISTED_ONLY',
      'MANUAL_HANDOFF_REQUIRED',
      'BLOCKED'
    )
  ),
  pipeline_status TEXT NOT NULL DEFAULT 'PREPARING' CHECK (
    pipeline_status IN (
      'DISCOVERED',
      'QUALIFIED',
      'PREPARING',
      'PENDING_APPROVAL',
      'READY_TO_SUBMIT',
      'SUBMITTED',
      'FAILED',
      'MANUAL_HANDOFF',
      'REJECTED',
      'DUPLICATE'
    )
  ),
  eligibility_score INTEGER NOT NULL DEFAULT 0 CHECK (eligibility_score BETWEEN 0 AND 100),
  generated_cover_letter TEXT NOT NULL DEFAULT '',
  screening_answers JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_fields TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ats_provider TEXT CHECK (ats_provider IN ('greenhouse', 'lever', 'ashby')),
  ats_board_token TEXT,
  ats_job_id TEXT,
  recipient_email TEXT,
  email_subject TEXT,
  email_delivery_status TEXT NOT NULL DEFAULT 'none' CHECK (
    email_delivery_status IN ('none', 'draft_created', 'sent', 'failed')
  ),
  idempotency_key TEXT NOT NULL,
  approved_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, discovered_job_id),
  UNIQUE (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_prepared_apps_user_status
  ON public.prepared_applications(user_id, pipeline_status, updated_at DESC);

-- 2. Authorized ATS Connectors Metadata (secrets live strictly server-side)
CREATE TABLE IF NOT EXISTS public.ats_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('greenhouse', 'lever', 'ashby')),
  board_token TEXT NOT NULL DEFAULT '',
  has_submission_credentials BOOLEAN NOT NULL DEFAULT false,
  permission_granted BOOLEAN NOT NULL DEFAULT false,
  auth_status TEXT NOT NULL DEFAULT 'unconfigured' CHECK (
    auth_status IN ('unconfigured', 'authorized', 'revoked', 'expired')
  ),
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider)
);

-- 3. Gmail OAuth Email Integration Metadata (OAuth tokens live strictly server-side)
CREATE TABLE IF NOT EXISTS public.oauth_email_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'gmail' CHECK (provider IN ('gmail')),
  sender_email TEXT,
  oauth_connected BOOLEAN NOT NULL DEFAULT false,
  default_create_draft BOOLEAN NOT NULL DEFAULT true,
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Immutable Submission Audit Logs (Append-only)
CREATE TABLE IF NOT EXISTS public.submission_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  prepared_application_id UUID REFERENCES public.prepared_applications(id) ON DELETE SET NULL,
  discovered_job_id UUID REFERENCES public.discovered_jobs(id) ON DELETE SET NULL,
  policy_decision TEXT NOT NULL,
  submission_method TEXT NOT NULL,
  pipeline_status TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'sambo',
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_submission_audit_user_created
  ON public.submission_audit_logs(user_id, created_at DESC);

-- Enforce immutability at database level (block UPDATE/DELETE on audit records)
CREATE OR REPLACE FUNCTION public.prevent_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'submission_audit_logs is immutable';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_submission_audit_immutable_upd ON public.submission_audit_logs;
CREATE TRIGGER trg_submission_audit_immutable_upd
  BEFORE UPDATE OR DELETE ON public.submission_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_mutation();

-- updated_at triggers
DROP TRIGGER IF EXISTS trg_prepared_applications_updated_at ON public.prepared_applications;
CREATE TRIGGER trg_prepared_applications_updated_at
  BEFORE UPDATE ON public.prepared_applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_ats_integrations_updated_at ON public.ats_integrations;
CREATE TRIGGER trg_ats_integrations_updated_at
  BEFORE UPDATE ON public.ats_integrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_oauth_email_connections_updated_at ON public.oauth_email_connections;
CREATE TRIGGER trg_oauth_email_connections_updated_at
  BEFORE UPDATE ON public.oauth_email_connections
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Row Level Security
ALTER TABLE public.prepared_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ats_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oauth_email_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owner full access" ON public.prepared_applications;
CREATE POLICY "Owner full access" ON public.prepared_applications
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Owner full access" ON public.ats_integrations;
CREATE POLICY "Owner full access" ON public.ats_integrations
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Owner full access" ON public.oauth_email_connections;
CREATE POLICY "Owner full access" ON public.oauth_email_connections
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Owner select audit logs" ON public.submission_audit_logs;
CREATE POLICY "Owner select audit logs" ON public.submission_audit_logs
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Owner insert audit logs" ON public.submission_audit_logs;
CREATE POLICY "Owner insert audit logs" ON public.submission_audit_logs
  FOR INSERT WITH CHECK (auth.uid() = user_id);
