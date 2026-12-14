import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { callNemotron } from '../_shared/nemotron.ts';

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

    const { message } = await req.json();
    if (typeof message !== 'string' || !message.trim()) {
      return jsonResponse({ error: 'Message is required' }, 400);
    }

    const userId = userData.user.id;

    // Ground Sambo in actual Supabase records (never fabricate stats)
    const [profileRes, usageRes, appsRes, jobsRes, responsesRes, agentRes] = await Promise.all([
      supabase.from('user_profiles').select('full_name, timezone, onboarding_completed, sambo_activated').eq('user_id', userId).maybeSingle(),
      supabase.rpc('get_daily_usage_status', { p_user_id: userId }),
      supabase.from('job_applications').select('job_title, company, status, match_score, applied_at, location').eq('user_id', userId).order('created_at', { ascending: false }).limit(25),
      supabase.from('discovered_jobs').select('title, company, location, employment_type, job_match_results(match_score, classification, matching_skills, missing_skills, explanation)').eq('user_id', userId).order('discovered_at', { ascending: false }).limit(25),
      supabase.from('application_responses').select('response_type, source, notes, interview_date').eq('user_id', userId).order('created_at', { ascending: false }).limit(15),
      supabase.from('agent_settings').select('status, daily_limit, model_identifier').eq('user_id', userId).maybeSingle(),
    ]);

    const context = {
      profile: profileRes.data,
      dailyUsage: usageRes.data,
      agentSettings: agentRes.data,
      recentApplications: appsRes.data ?? [],
      discoveredJobs: jobsRes.data ?? [],
      responses: responsesRes.data ?? [],
    };

    const started = Date.now();
    const completion = await callNemotron({
      modelOverride: agentRes.data?.model_identifier,
      temperature: 0.3,
      systemPrompt: `You are Sambo, the AI job application assistant for jobs$11:11.
CRITICAL GROUNDING RULES:
1. Answer ONLY using the grounded Supabase database context provided below.
2. NEVER invent application counts, companies, job scores, or recruiter responses.
3. If the user asks to pause or resume Sambo, confirm whether you recommend using the Pause/Resume action and state the current status from agentSettings.
4. Be concise, clear, and helpful for CSE students and graduates.`,
      userPrompt: `Database Context:\n${JSON.stringify(context)}\n\nUser Question: ${message}`,
    });

    await supabase.from('agent_execution_logs').insert({
      user_id: userId,
      task_type: 'sambo_chat',
      model_identifier: completion.model,
      status: 'success',
      latency_ms: Date.now() - started,
    });

    return jsonResponse({ reply: completion.content, model: completion.model });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Chat completion failed';
    console.error('[sambo-chat] Error:', message);
    return jsonResponse({ error: message }, 500);
  }
});
