import type {
  AICompletionResult,
  AIModelProvider,
  StructuredAICompletionRequest,
} from '@jobs1111/shared-types';
import { ExternalServiceError } from '@jobs1111/shared-utils';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LocalServerNemotronProvider } from './LocalServerNemotronProvider';

/**
 * NVIDIA Nemotron provider backed by Supabase Edge Functions.
 * Keeps NVIDIA_API_KEY strictly on the server while satisfying AIModelProvider (DIP/OCP).
 * If Edge Functions are not yet deployed on the Supabase project, delegates seamlessly to
 * LocalServerNemotronProvider (/api/ai/complete) in local dev mode.
 */
export class NemotronEdgeProvider implements AIModelProvider {
  public readonly providerName = 'NVIDIA Nemotron (NIM Edge)';
  public readonly modelId: string;
  private readonly client: SupabaseClient;
  private readonly localServerFallback = new LocalServerNemotronProvider();

  constructor(client: SupabaseClient, modelId = 'nvidia/nemotron-3.5-lightning-30b-a3b') {
    this.client = client;
    this.modelId = modelId;
  }

  public async complete(request: StructuredAICompletionRequest): Promise<AICompletionResult> {
    try {
      const { data, error } = await this.client.functions.invoke('sambo-chat', {
        body: {
          message: request.userPrompt,
          systemPrompt: request.systemPrompt,
        },
      });

      if (error) {
        return this.localServerFallback.complete(request);
      }

      const reply = data?.reply;
      if (typeof reply !== 'string') {
        throw new ExternalServiceError('NVIDIA Nemotron Edge', 'Invalid response payload');
      }

      return {
        content: reply,
        model: data.model ?? this.modelId,
      };
    } catch {
      return this.localServerFallback.complete(request);
    }
  }

  public async completeJson<T>(
    request: StructuredAICompletionRequest,
    validator: (raw: unknown) => T,
  ): Promise<{ data: T; raw: AICompletionResult }> {
    const fnName =
      request.schemaName === 'resume_extraction'
        ? 'analyze-resume'
        : request.schemaName === 'job_evaluation'
          ? 'evaluate-job'
          : 'sambo-chat';

    try {
      const payload =
        fnName === 'analyze-resume'
          ? { resumeText: request.userPrompt }
          : JSON.parse(request.userPrompt);

      const { data, error } = await this.client.functions.invoke(fnName, {
        body: payload,
      });

      if (error) {
        return this.localServerFallback.completeJson(request, validator);
      }

      const validated = validator(data?.data ?? data);
      return {
        data: validated,
        raw: {
          content: JSON.stringify(data?.data ?? data),
          model: data?.model ?? this.modelId,
        },
      };
    } catch {
      return this.localServerFallback.completeJson(request, validator);
    }
  }
}
