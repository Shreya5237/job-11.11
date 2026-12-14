import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { callNemotron, extractJsonObject } from '../_shared/nemotron.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse({ error: 'Missing Authorization header' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const { resumeText } = await req.json();
    if (typeof resumeText !== 'string' || resumeText.trim().length < 20) {
      return jsonResponse({ error: 'resumeText must contain at least 20 characters' }, 400);
    }

    const started = Date.now();
    const completion = await callNemotron({
      jsonMode: true,
      temperature: 0.1,
      systemPrompt: `You are Sambo, a precise resume extraction engine for CSE students and software engineers.
Extract ONLY facts explicitly present in the resume text. NEVER invent or assume skills, degrees, companies, or CGPA.
Return valid JSON matching this exact structure:
{
  "fullName": string | null,
  "email": string | null,
  "phoneNumber": string | null,
  "college": string | null,
  "degree": string | null,
  "specialization": string | null,
  "graduationYear": number | null,
  "cgpa": string | null,
  "programmingLanguages": string[],
  "technicalSkills": string[],
  "frameworks": string[],
  "databases": string[],
  "tools": string[],
  "projects": [{ "title": string, "description": string, "technologies": string[] }],
  "internships": [{ "company": string, "role": string, "duration": string, "description": string }],
  "workExperience": [{ "company": string, "role": string, "duration": string, "description": string }],
  "certifications": string[],
  "achievements": string[],
  "rawSummary": string | null
}`,
      userPrompt: `Extract structured resume fields from the following resume text:\n\n${resumeText.slice(0, 16000)}`,
    });

    const parsed = extractJsonObject(completion.content);

    await supabase.from('agent_execution_logs').insert({
      user_id: userData.user.id,
      task_type: 'resume_extraction',
      model_identifier: completion.model,
      status: 'success',
      latency_ms: Date.now() - started,
    });

    return jsonResponse({ data: parsed, model: completion.model });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Resume analysis failed';
    console.error('[analyze-resume] Error:', message);
    return jsonResponse({ error: message }, 500);
  }
});
