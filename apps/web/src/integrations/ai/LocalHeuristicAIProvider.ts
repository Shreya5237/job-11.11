import type {
  AICompletionResult,
  AIModelProvider,
  StructuredAICompletionRequest,
} from '@jobs1111/shared-types';
import { computeWeightedJobMatch } from '@jobs1111/shared-utils';

/**
 * Deterministic local AIModelProvider used when Supabase Edge Functions / NVIDIA NIM
 * are not configured yet (e.g., offline Vitest / Playwright verification).
 * Substitutable via Liskov Substitution Principle without touching business logic.
 * Never fabricates resume skills or fake application stats.
 */
export class LocalHeuristicAIProvider implements AIModelProvider {
  public readonly providerName = 'Local Deterministic Fallback (Configure NVIDIA_API_KEY for live Nemotron)';
  public readonly modelId = 'local-deterministic-v1';

  public async complete(request: StructuredAICompletionRequest): Promise<AICompletionResult> {
    return {
      content: this.answerFromContext(request.userPrompt),
      model: this.modelId,
    };
  }

  public async completeJson<T>(
    request: StructuredAICompletionRequest,
    validator: (raw: unknown) => T,
  ): Promise<{ data: T; raw: AICompletionResult }> {
    if (request.schemaName !== 'job_evaluation') {
      throw new Error(`LocalHeuristicAIProvider does not handle JSON schema ${request.schemaName}`);
    }

    const parsed = JSON.parse(request.userPrompt);
    const rawObj = computeWeightedJobMatch({
      job: parsed.job,
      resume: parsed.resumeSummary,
      education: parsed.education ?? [],
      preferences: parsed.preferencesSummary,
    });

    const validated = validator(rawObj);
    return {
      data: validated,
      raw: {
        content: JSON.stringify(validated),
        model: this.modelId,
      },
    };
  }

  private answerFromContext(prompt: string): string {
    try {
      const jsonMatch = prompt.match(/Database Context:\n([\s\S]*?)\n\nUser Question: ([\s\S]*)$/);
      if (!jsonMatch) {
        return 'I am Sambo. Connect your Supabase & NVIDIA Nemotron backend in .env for full natural-language reasoning, or ask about your tracked jobs and applications.';
      }
      const ctx = JSON.parse(jsonMatch[1]!) as {
        dailyUsage?: { submittedCount: number; dailyLimit: number };
        recentApplications?: Array<{ jobTitle: string; company: string; status: string; matchScore?: number }>;
        discoveredJobs?: Array<{ title: string; company: string; location?: string; match?: { matchScore: number; explanation?: string } }>;
        responses?: Array<{ responseType: string; notes?: string }>;
        agentSettings?: { status: string };
      };
      const question = (jsonMatch[2] ?? '').toLowerCase();

      if (question.includes('how many') && question.includes('today')) {
        const count = ctx.dailyUsage?.submittedCount ?? 0;
        const limit = ctx.dailyUsage?.dailyLimit ?? 20;
        return `You have submitted ${count} of ${limit} applications today (${Math.max(0, limit - count)} remaining until midnight reset).`;
      }

      if (question.includes('which companies') || question.includes('applied')) {
        const apps = ctx.recentApplications ?? [];
        if (apps.length === 0) return 'You have not submitted any applications yet.';
        return `You have ${apps.length} recorded application(s): ${apps
          .map((a) => `${a.jobTitle} at ${a.company} (${a.status})`)
          .join('; ')}.`;
      }

      if (question.includes('pending') || question.includes('awaiting')) {
        const pending = (ctx.recentApplications ?? []).filter((a) =>
          ['Applied', 'Awaiting Approval', 'Discovered', 'Evaluated'].includes(a.status),
        );
        return pending.length === 0
          ? 'You have no pending applications right now.'
          : `Pending applications (${pending.length}): ${pending.map((a) => `${a.jobTitle} at ${a.company} (${a.status})`).join(', ')}.`;
      }

      if (question.includes('response')) {
        const resps = ctx.responses ?? [];
        return resps.length === 0
          ? 'No responses have been recorded yet.'
          : `You have ${resps.length} recorded response(s): ${resps.map((r) => r.responseType).join(', ')}.`;
      }

      if (question.includes('85%') || question.includes('match') || question.includes('find') || question.includes('remote') || question.includes('chennai')) {
        const jobs = ctx.discoveredJobs ?? [];
        const filtered = jobs.filter((j) => {
          if (question.includes('85%') && (j.match?.matchScore ?? 0) < 85) return false;
          if (question.includes('remote') && !(j.location ?? '').toLowerCase().includes('remote')) return false;
          if (question.includes('chennai') && !(j.location ?? '').toLowerCase().includes('chennai')) return false;
          return true;
        });
        if (filtered.length === 0) {
          return 'No discovered jobs in your database currently match those criteria.';
        }
        return `Found ${filtered.length} matching opportunity(ies): ${filtered
          .map((j) => `${j.title} at ${j.company} (${j.match?.matchScore ?? 'Unscored'}%)`)
          .join('; ')}.`;
      }

      if (question.includes('pause')) {
        return `Sambo is currently "${ctx.agentSettings?.status ?? 'inactive'}". Use the Pause Sambo button in the header or confirm below to pause automation.`;
      }

      if (question.includes('resume sambo')) {
        return `Sambo is currently "${ctx.agentSettings?.status ?? 'inactive'}". Use the Resume Sambo control in the header to activate job evaluation.`;
      }

      return `Grounded Summary: ${ctx.dailyUsage?.submittedCount ?? 0}/${ctx.dailyUsage?.dailyLimit ?? 20} applications used today, ${(ctx.discoveredJobs ?? []).length} discovered jobs, ${(ctx.recentApplications ?? []).length} tracked applications, and ${(ctx.responses ?? []).length} recorded responses.`;
    } catch {
      return 'Unable to parse database context for this query.';
    }
  }
}
