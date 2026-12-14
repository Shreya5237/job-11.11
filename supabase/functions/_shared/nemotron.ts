export interface NemotronRequest {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  modelOverride?: string;
}

export interface NemotronResponse {
  content: string;
  model: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

/**
 * Server-side NVIDIA Nemotron NIM client.
 * Reads NVIDIA_API_KEY, NVIDIA_NIM_BASE_URL, NVIDIA_MODEL_ID, NVIDIA_TIMEOUT_MS from Deno.env.
 * Never logs raw resume or PII content in error logs.
 */
export async function callNemotron(req: NemotronRequest): Promise<NemotronResponse> {
  const apiKey = Deno.env.get('NVIDIA_API_KEY');
  if (!apiKey) {
    throw new Error('NVIDIA_API_KEY is not configured on the server.');
  }

  const baseUrl = (Deno.env.get('NVIDIA_NIM_BASE_URL') || 'https://integrate.api.nvidia.com/v1').replace(/\/$/, '');
  const modelId = req.modelOverride || Deno.env.get('NVIDIA_MODEL_ID') || 'nvidia/nemotron-3.5-lightning-30b-a3b';
  const timeoutMs = Number(Deno.env.get('NVIDIA_TIMEOUT_MS') || '30000');

  const maxAttempts = 3;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const payload: Record<string, unknown> = {
        model: modelId,
        messages: [
          { role: 'system', content: req.systemPrompt },
          { role: 'user', content: req.userPrompt },
        ],
        temperature: req.temperature ?? 0.2,
        max_tokens: req.maxTokens ?? 2048,
      };

      if (req.jsonMode) {
        payload.response_format = { type: 'json_object' };
      }

      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        const status = response.status;
        if (status >= 500 || status === 429) {
          throw new Error(`NVIDIA NIM temporary failure (HTTP ${status})`);
        }
        throw new Error(`NVIDIA NIM request rejected (HTTP ${status})`);
      }

      const json = await response.json();
      const content = json?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        throw new Error('NVIDIA NIM returned an empty completion');
      }

      return {
        content,
        model: json.model || modelId,
        usage: json.usage,
      };
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 300 * Math.pow(2, attempt - 1)));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('NVIDIA NIM invocation failed');
}

export function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fencedMatch?.[1]?.trim() || trimmed;
  return JSON.parse(candidate);
}
