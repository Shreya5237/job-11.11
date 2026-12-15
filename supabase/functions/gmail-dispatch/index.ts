import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

async function getGmailAccessToken(): Promise<string> {
  const clientId = Deno.env.get('GMAIL_OAUTH_CLIENT_ID');
  const clientSecret = Deno.env.get('GMAIL_OAUTH_CLIENT_SECRET');
  const refreshToken = Deno.env.get('GMAIL_OAUTH_REFRESH_TOKEN');
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('Gmail OAuth server secrets are not configured.');
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  if (!tokenRes.ok) {
    throw new Error(`Gmail OAuth token exchange failed (HTTP ${tokenRes.status})`);
  }
  const tokenJson = await tokenRes.json();
  return tokenJson.access_token;
}

function buildMimeMessage(params: {
  to: string;
  subject: string;
  body: string;
  attachmentName?: string;
  attachmentBase64?: string;
}): string {
  const boundary = `sambo_${Date.now()}`;
  const lines = [
    `To: ${params.to}`,
    `Subject: ${params.subject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    params.body,
  ];

  if (params.attachmentBase64 && params.attachmentName) {
    lines.push(
      `--${boundary}`,
      `Content-Type: application/pdf; name="${params.attachmentName}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${params.attachmentName}"`,
      '',
      params.attachmentBase64,
    );
  }

  lines.push(`--${boundary}--`);
  const raw = lines.join('\r\n');
  return btoa(unescape(encodeURIComponent(raw))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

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
    const { preparedApplicationId, mode, recipientEmail, subject, body, resumeStoragePath, resumeFileName } =
      await req.json();

    if (!recipientEmail || !subject || !body) {
      return jsonResponse({ error: 'Recipient email, subject, and body are required' }, 400);
    }

    // Never send an email unless explicitly approved in prepared_applications
    if (mode === 'send') {
      const { data: prep } = await supabase
        .from('prepared_applications')
        .select('approved_at, pipeline_status')
        .eq('id', preparedApplicationId)
        .eq('user_id', userId)
        .maybeSingle();

      if (!prep?.approved_at || prep.pipeline_status === 'REJECTED') {
        return jsonResponse({ error: 'Explicit user approval is required before sending recruitment emails' }, 403);
      }
    }

    let attachmentBase64: string | undefined;
    if (resumeStoragePath) {
      const { data: blob } = await supabase.storage.from('resumes').download(resumeStoragePath);
      if (blob) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = '';
        for (const b of bytes) binary += String.fromCharCode(b);
        attachmentBase64 = btoa(binary);
      }
    }

    const accessToken = await getGmailAccessToken();
    const rawMime = buildMimeMessage({
      to: recipientEmail,
      subject,
      body,
      attachmentName: resumeFileName || 'resume.pdf',
      attachmentBase64,
    });

    const gmailUrl =
      mode === 'send'
        ? 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send'
        : 'https://gmail.googleapis.com/gmail/v1/users/me/drafts';

    const gmailBody = mode === 'send' ? { raw: rawMime } : { message: { raw: rawMime } };

    const gmailRes = await fetch(gmailUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(gmailBody),
    });

    if (!gmailRes.ok) {
      const errText = await gmailRes.text();
      return jsonResponse({
        ok: false,
        deliveryStatus: 'failed',
        error: `Gmail API returned HTTP ${gmailRes.status}: ${errText.slice(0, 200)}`,
      }, 502);
    }

    const gmailJson = await gmailRes.json();
    return jsonResponse({
      ok: true,
      deliveryStatus: mode === 'send' ? 'sent' : 'draft_created',
      messageId: gmailJson.id,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Email dispatch failed';
    console.error('[gmail-dispatch] Error:', message);
    return jsonResponse({ ok: false, deliveryStatus: 'failed', error: message }, 500);
  }
});
