import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'Unauthorized' }, 401);

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) return jsonResponse({ error: 'Unauthorized' }, 401);

    const userId = userData.user.id;
    const body = await req.json();

    const connectionState = body.linkedinSessionDetected ? 'LinkedIn Session Available' : 'Connected';

    await supabase.from('extension_connections').upsert(
      {
        user_id: userId,
        extension_version: body.extensionVersion || '1.0.0',
        connection_state: connectionState,
        linkedin_session_detected: Boolean(body.linkedinSessionDetected),
        last_sync_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );

    const syncedJobs = [];
    if (Array.isArray(body.discoveredJobs)) {
      for (const job of body.discoveredJobs.slice(0, 20)) {
        const { data: upserted } = await supabase
          .from('discovered_jobs')
          .upsert(
            {
              user_id: userId,
              platform: 'linkedin',
              external_job_id: job.externalJobId,
              job_url: job.jobUrl,
              title: job.title,
              company: job.company,
              location: job.location ?? null,
              employment_type: job.employmentType ?? null,
              work_mode: job.workMode ?? null,
              experience_requirements: job.experienceRequirements ?? null,
              salary_text: job.salaryText ?? null,
              description: job.description,
            },
            { onConflict: 'user_id,platform,external_job_id' },
          )
          .select()
          .single();

        if (upserted) syncedJobs.push(upserted);
      }
    }

    let submissionResult = null;
    if (body.confirmedSubmission?.discoveredJobId) {
      const { data: rpcData, error: rpcErr } = await supabase.rpc('submit_job_application_atomic', {
        p_user_id: userId,
        p_discovered_job_id: body.confirmedSubmission.discoveredJobId,
        p_resume_id: body.confirmedSubmission.resumeId ?? null,
      });
      if (rpcErr) throw rpcErr;
      submissionResult = rpcData;
    }

    const { data: usage } = await supabase.rpc('get_daily_usage_status', { p_user_id: userId });

    return jsonResponse({
      syncedCount: syncedJobs.length,
      syncedJobs,
      submissionResult,
      usage,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Extension sync failed';
    console.error('[extension-sync] Error:', message);
    return jsonResponse({ error: message }, 500);
  }
});
