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
    const { preparedApplicationId, provider, boardToken, externalJobId, candidate, coverLetter, answers, idempotencyKey } =
      await req.json();

    if (!provider || !boardToken || !externalJobId || !candidate?.email || !candidate?.fullName) {
      return jsonResponse({ error: 'Missing required ATS submission fields' }, 400);
    }

    // Verify user has explicit permission recorded in ats_integrations
    const { data: integration } = await supabase
      .from('ats_integrations')
      .select('*')
      .eq('user_id', userId)
      .eq('provider', provider)
      .maybeSingle();

    if (!integration?.permission_granted || !integration?.has_submission_credentials || integration.auth_status !== 'authorized') {
      return jsonResponse({ error: 'Authorized ATS submission permission or credentials missing' }, 403);
    }

    const secretMap: Record<string, string | undefined> = {
      greenhouse: Deno.env.get('GREENHOUSE_HARVEST_API_KEY'),
      lever: Deno.env.get('LEVER_API_KEY'),
      ashby: Deno.env.get('ASHBY_API_KEY'),
    };
    const apiKey = secretMap[provider];
    if (!apiKey) {
      return jsonResponse({ error: `Server secret for ${provider} ATS is not configured.` }, 503);
    }

    let endpoint = '';
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Idempotency-Key': String(idempotencyKey || preparedApplicationId),
    };
    let payload: Record<string, unknown> = {};

    if (provider === 'greenhouse') {
      endpoint = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardToken)}/jobs/${encodeURIComponent(externalJobId)}`;
      headers['Authorization'] = `Basic ${btoa(`${apiKey}:`)}`;
      payload = {
        first_name: candidate.fullName.split(/\s+/)[0] || candidate.fullName,
        last_name: candidate.fullName.split(/\s+/).slice(1).join(' ') || 'Candidate',
        email: candidate.email,
        phone: candidate.phone || undefined,
        cover_letter_text: coverLetter,
        answers,
      };
    } else if (provider === 'lever') {
      endpoint = `https://api.lever.co/v0/postings/${encodeURIComponent(boardToken)}/${encodeURIComponent(externalJobId)}?key=${encodeURIComponent(apiKey)}`;
      payload = {
        name: candidate.fullName,
        email: candidate.email,
        phone: candidate.phone || '',
        comments: coverLetter,
      };
    } else if (provider === 'ashby') {
      endpoint = `https://api.ashbyhq.com/applicationForm.submit`;
      headers['Authorization'] = `Basic ${btoa(`${apiKey}:`)}`;
      payload = {
        jobPostingId: externalJobId,
        applicationForm: {
          fieldSubmissions: [
            { path: '_systemfield_name', value: candidate.fullName },
            { path: '_systemfield_email', value: candidate.email },
            ...(answers || []).map((a: { questionId: string; answer: string }) => ({
              path: a.questionId,
              value: a.answer,
            })),
          ],
        },
      };
    } else {
      return jsonResponse({ error: 'Unsupported ATS provider' }, 400);
    }

    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    if (upstream.status === 429) {
      return jsonResponse({ verifiedSubmitted: false, failureReason: 'ATS rate limit exceeded (HTTP 429)' }, 429);
    }

    if (!upstream.ok) {
      const errBody = await upstream.text();
      return jsonResponse({
        verifiedSubmitted: false,
        failureReason: `ATS rejected submission (HTTP ${upstream.status}): ${errBody.slice(0, 200)}`,
      }, 502);
    }

    const respJson = await upstream.json().catch(() => ({}));
    return jsonResponse({
      verifiedSubmitted: true,
      confirmationId: respJson.id || respJson.applicationId || idempotencyKey,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'ATS dispatch failed';
    console.error('[ats-dispatch] Error:', message);
    return jsonResponse({ verifiedSubmitted: false, failureReason: message }, 500);
  }
});
