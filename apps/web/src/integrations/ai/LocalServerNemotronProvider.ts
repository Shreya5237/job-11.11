import type {
  AICompletionResult,
  AIModelProvider,
  StructuredAICompletionRequest,
} from '@jobs1111/shared-types';
import { LocalHeuristicAIProvider } from './LocalHeuristicAIProvider';

/**
 * Calls the local Node server-side `/api/ai/complete` middleware (which holds NVIDIA_API_KEY
 * strictly on the server). Gracefully falls back to LocalHeuristicAIProvider if the server
 * proxy is unavailable or unconfigured.
 */
export class LocalServerNemotronProvider implements AIModelProvider {
  public readonly providerName = 'NVIDIA Nemotron (Server Proxy)';
  public readonly modelId = 'nvidia/nemotron-3.5-lightning-30b-a3b';
  private readonly fallback = new LocalHeuristicAIProvider();

  public async complete(request: StructuredAICompletionRequest): Promise<AICompletionResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch('/api/ai/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemPrompt: request.systemPrompt,
          userPrompt: request.userPrompt,
          temperature: request.temperature ?? 0.2,
          maxTokens: request.maxTokens ?? 2048,
          jsonMode: request.responseFormat === 'json',
        }),
      });

      if (!res.ok) {
        return this.fallback.complete(request);
      }

      const data = (await res.json()) as { content?: string; model?: string };
      if (typeof data.content !== 'string' || !data.content.trim()) {
        return this.fallback.complete(request);
      }

      return {
        content: data.content,
        model: data.model ?? this.modelId,
      };
    } catch {
      return this.fallback.complete(request);
    } finally {
      clearTimeout(timer);
    }
  }

  public async completeJson<T>(
    request: StructuredAICompletionRequest,
    validator: (raw: unknown) => T,
  ): Promise<{ data: T; raw: AICompletionResult }> {
    const systemWithFormat =
      request.schemaName === 'resume_extraction'
        ? `${request.systemPrompt}\nReturn ONLY valid JSON matching: {"fullName":string|null,"email":string|null,"phoneNumber":string|null,"college":string|null,"degree":string|null,"specialization":string|null,"graduationYear":number|null,"cgpa":string|null,"programmingLanguages":string[],"technicalSkills":string[],"frameworks":string[],"databases":string[],"tools":string[],"projects":[],"internships":[],"workExperience":[],"certifications":[],"achievements":[],"rawSummary":string|null}. Never invent fields.`
        : request.schemaName === 'job_evaluation'
          ? `${request.systemPrompt}\nReturn ONLY valid JSON with: {"matchScore":number(0-100),"classification":"Strong Match"|"Good Match"|"Low Match"|"Not Eligible"|"Needs Review","matchingSkills":string[],"missingSkills":string[],"experienceCompatibility":string,"educationCompatibility":string,"locationCompatibility":string,"explanation":string,"recommendation":string}.`
          : request.systemPrompt;

    const completion = await this.complete({
      ...request,
      systemPrompt: systemWithFormat,
      responseFormat: 'json',
    });

    if (completion.model === this.fallback.modelId) {
      return this.fallback.completeJson(request, validator);
    }

    const trimmed = completion.content.trim();
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    const parsed = JSON.parse(fenced?.[1]?.trim() || trimmed);
    const validated = validator(parsed);

    return {
      data: validated,
      raw: completion,
    };
  }
}
