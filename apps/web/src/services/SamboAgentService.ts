import type {
  AgentMessage,
  AgentSettings,
  AIModelProvider,
  IAgentRepository,
  IApplicationRepository,
  IJobRepository,
  IProfileRepository,
  IResumeRepository,
  UUID,
} from '@jobs1111/shared-types';
import type { DailyLimitService } from './DailyLimitService.js';

/**
 * Retrieves grounded application/job/profile context for Sambo without leaking raw PII unnecessarily.
 */
export class AgentContextBuilder {
  constructor(
    private readonly profileRepo: IProfileRepository,
    private readonly resumeRepo: IResumeRepository,
    private readonly jobRepo: IJobRepository,
    private readonly applicationRepo: IApplicationRepository,
    private readonly dailyLimitService: DailyLimitService,
    private readonly agentRepo: IAgentRepository,
  ) {}

  public async buildContext(userId: UUID, timezone: string) {
    const [profile, resume, preferences, jobs, applications, responses, dailyUsage, agentSettings] =
      await Promise.all([
        this.profileRepo.getProfile(userId),
        this.resumeRepo.getPrimaryResume(userId),
        this.profileRepo.getPreferences(userId),
        this.jobRepo.listDiscoveredJobs(userId),
        this.applicationRepo.listApplications(userId),
        this.applicationRepo.listResponses(userId),
        this.dailyLimitService.getUsage(userId, timezone),
        this.agentRepo.getSettings(userId),
      ]);

    return {
      profile: profile
        ? {
            fullName: profile.fullName,
            timezone: profile.timezone,
            onboardingCompleted: profile.onboardingCompleted,
            samboActivated: profile.samboActivated,
          }
        : null,
      resumeSkills: resume
        ? {
            languages: resume.parsedData.programmingLanguages,
            technicalSkills: resume.parsedData.technicalSkills,
            frameworks: resume.parsedData.frameworks,
            databases: resume.parsedData.databases,
            degree: resume.parsedData.degree,
          }
        : null,
      preferences: preferences
        ? {
            roles: [...preferences.roles, ...preferences.customRoles],
            locations: preferences.locations,
            employmentTypes: preferences.employmentTypes,
            experienceLevel: preferences.experienceLevel,
          }
        : null,
      dailyUsage,
      agentSettings: {
        status: agentSettings.status,
        dailyLimit: agentSettings.dailyLimit,
        modelIdentifier: agentSettings.modelIdentifier,
      },
      discoveredJobs: jobs.slice(0, 25).map((j) => ({
        title: j.title,
        company: j.company,
        location: j.location,
        employmentType: j.employmentType,
        match: j.match
          ? {
              matchScore: j.match.matchScore,
              classification: j.match.classification,
              matchingSkills: j.match.matchingSkills,
              missingSkills: j.match.missingSkills,
              explanation: j.match.explanation,
            }
          : null,
      })),
      recentApplications: applications.slice(0, 25).map((a) => ({
        jobTitle: a.jobTitle,
        company: a.company,
        status: a.status,
        matchScore: a.matchScore,
        appliedAt: a.appliedAt,
        location: a.location,
      })),
      responses: responses.slice(0, 15).map((r) => ({
        responseType: r.responseType,
        source: r.source,
        interviewDate: r.interviewDate,
        notes: r.notes,
      })),
    };
  }
}

export class SamboAgentService {
  constructor(
    private readonly agentRepo: IAgentRepository,
    private readonly contextBuilder: AgentContextBuilder,
    private readonly aiProvider: AIModelProvider,
  ) {}

  public async getSettings(userId: UUID): Promise<AgentSettings> {
    return this.agentRepo.getSettings(userId);
  }

  public async setAgentStatus(userId: UUID, status: AgentSettings['status']): Promise<AgentSettings> {
    return this.agentRepo.updateSettings(userId, { status });
  }

  public async updateSettings(userId: UUID, patch: Partial<AgentSettings>): Promise<AgentSettings> {
    return this.agentRepo.updateSettings(userId, patch);
  }

  public async listMessages(userId: UUID): Promise<AgentMessage[]> {
    return this.agentRepo.listMessages(userId);
  }

  public async askSambo(userId: UUID, timezone: string, question: string): Promise<AgentMessage> {
    const trimmed = question.trim();
    const convId = userId;

    await this.agentRepo.appendMessage({
      conversationId: convId,
      userId,
      role: 'user',
      content: trimmed,
    });

    const lower = trimmed.toLowerCase();
    if (lower === 'pause sambo' || lower === 'pause sambo.') {
      await this.setAgentStatus(userId, 'paused');
      return this.agentRepo.appendMessage({
        conversationId: convId,
        userId,
        role: 'assistant',
        content: 'Sambo is now paused. Automatic job discovery and application actions are halted until you resume.',
      });
    }

    if (lower === 'resume sambo' || lower === 'resume sambo.') {
      await this.setAgentStatus(userId, 'active');
      return this.agentRepo.appendMessage({
        conversationId: convId,
        userId,
        role: 'assistant',
        content: 'Sambo is now active again and ready to evaluate LinkedIn opportunities against your profile.',
      });
    }

    const context = await this.contextBuilder.buildContext(userId, timezone);
    const completion = await this.aiProvider.complete({
      systemPrompt:
        'You are Sambo, the AI job application assistant for jobs$11:11. Answer strictly from the provided Database Context. Never invent stats or applications.',
      userPrompt: `Database Context:\n${JSON.stringify(context)}\n\nUser Question: ${trimmed}`,
    });

    return this.agentRepo.appendMessage({
      conversationId: convId,
      userId,
      role: 'assistant',
      content: completion.content,
      metadata: { model: completion.model },
    });
  }
}
