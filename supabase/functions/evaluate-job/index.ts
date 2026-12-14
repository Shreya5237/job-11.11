import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { callNemotron, extractJsonObject } from '../_shared/nemotron.ts';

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

    const { job, resumeSummary, preferencesSummary } = await req.json();
    if (!job?.title || !job?.description) {
      return jsonResponse({ error: 'Job title and description are required' }, 400);
    }

    const started = Date.now();
    const completion = await callNemotron({
      jsonMode: true,
      temperature: 0.15,
      systemPrompt: `You are Sambo, an AI career compatibility evaluator.
Evaluate the job description strictly against the candidate's reviewed resume and preferences.
Never fabricate requirements or guarantee eligibility.
Return JSON with:
{
  "extractedRequirements": {
    "requiredQualifications": string[],
    "requiredTechnicalSkills": string[],
    "preferredSkills": string[],
    "responsibilities": string[],
    "experienceRequirements": string | null,
    "salaryInformation": string | null
  },
  "evaluation": {
    "matchScore": number (0-100),
    "classification": "Strong Match" | "Good Match" | "Low Match" | "Not Eligible" | "Needs Review",
    "matchingSkills": string[],
    "missingSkills": string[],
    "experienceCompatibility": string,
    "educationCompatibility": string,
    "locationCompatibility": string,
    "explanation": string,
    "recommendation": string
  }
}`,
      userPrompt: JSON.stringify({ job, resumeSummary, preferencesSummary }),
    });

    const parsed = extractJsonObject(completion.content);

    await supabase.from('agent_execution_logs').insert({
      user_id: userData.user.id,
      task_type: 'job_matching',
      model_identifier: completion.model,
      status: 'success',
      latency_ms: Date.now() - started,
    });

    return jsonResponse({ data: parsed, model: completion.model });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Job evaluation failed';
    console.error('[evaluate-job] Error:', message);
    return jsonResponse({ error: message }, 500);
  }
});
