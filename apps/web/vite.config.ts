import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

function loadServerSecrets(): Record<string, string> {
  const env: Record<string, string> = {};
  const candidates = [
    path.resolve(__dirname, '../../supabase/.env'),
    path.resolve(__dirname, '../../.env'),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m?.[1] && m[2] !== undefined) {
        env[m[1]] = m[2].trim();
      }
    }
  }
  return env;
}

/**
 * Node-only dev server middleware so NVIDIA_API_KEY stays strictly server-side
 * and is never included in browser bundles.
 */
function nemotronDevProxyPlugin(): Plugin {
  return {
    name: 'nemotron-dev-proxy',
    configureServer(server) {
      server.middlewares.use('/api/ai/complete', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        const secrets = loadServerSecrets();
        const apiKey = process.env.NVIDIA_API_KEY || secrets.NVIDIA_API_KEY;
        if (!apiKey || apiKey.includes('your-nvidia-nim-api-key')) {
          res.statusCode = 503;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'NVIDIA_API_KEY not configured on server' }));
          return;
        }

        const baseUrl = (
          process.env.NVIDIA_NIM_BASE_URL ||
          secrets.NVIDIA_NIM_BASE_URL ||
          'https://integrate.api.nvidia.com/v1'
        ).replace(/\/$/, '');
        const modelId =
          process.env.NVIDIA_MODEL_ID ||
          secrets.NVIDIA_MODEL_ID ||
          'nvidia/nemotron-3.5-lightning-30b-a3b';
        const timeoutMs = Number(process.env.NVIDIA_TIMEOUT_MS || secrets.NVIDIA_TIMEOUT_MS || '30000');

        let rawBody = '';
        req.on('data', (chunk) => {
          rawBody += chunk;
        });

        req.on('end', async () => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), timeoutMs);
          try {
            const parsed = JSON.parse(rawBody || '{}');
            const upstream = await fetch(`${baseUrl}/chat/completions`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                model: modelId,
                messages: [
                  { role: 'system', content: parsed.systemPrompt || 'You are Sambo.' },
                  { role: 'user', content: parsed.userPrompt || '' },
                ],
                temperature: parsed.temperature ?? 0.2,
                max_tokens: parsed.maxTokens ?? 2048,
                ...(parsed.jsonMode ? { response_format: { type: 'json_object' } } : {}),
              }),
              signal: controller.signal,
            });

            const json = await upstream.json();
            if (!upstream.ok) {
              res.statusCode = upstream.status;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: `NVIDIA NIM returned HTTP ${upstream.status}` }));
              return;
            }

            const content = json?.choices?.[0]?.message?.content ?? '';
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ content, model: json?.model || modelId }));
          } catch (err) {
            res.statusCode = 502;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                error: err instanceof Error ? err.message : 'Upstream Nemotron call failed',
              }),
            );
          } finally {
            clearTimeout(timer);
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), nemotronDevProxyPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
  },
});
