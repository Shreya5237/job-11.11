import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'Unauthorized' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: authError } = await anonClient.auth.getUser();
    if (authError || !userData.user) return jsonResponse({ error: 'Unauthorized' }, 401);

    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!serviceRoleKey) {
      return jsonResponse({ error: 'Server service role key not configured' }, 500);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // Clean up private storage objects for user's resumes first
    const { data: files } = await adminClient.storage.from('resumes').list(userData.user.id);
    if (files && files.length > 0) {
      const paths = files.map((f) => `${userData.user.id}/${f.name}`);
      await adminClient.storage.from('resumes').remove(paths);
    }

    const { error: deleteErr } = await adminClient.auth.admin.deleteUser(userData.user.id);
    if (deleteErr) throw deleteErr;

    return jsonResponse({ deleted: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Account deletion failed';
    console.error('[delete-account] Error:', message);
    return jsonResponse({ error: message }, 500);
  }
});
