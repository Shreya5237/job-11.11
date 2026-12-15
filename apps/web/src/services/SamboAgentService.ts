import {
  CSE_ROLE_CATEGORIES,
  EMPLOYMENT_TYPE_OPTIONS,
  EXPERIENCE_LEVEL_OPTIONS,
  FULLTIME_SALARY_RANGES,
  SUGGESTED_LOCATIONS,
  type AgentMessage,
  type AgentSettings,
  type AIModelProvider,
  type IAgentRepository,
  type IApplicationRepository,
  type IJobRepository,
  type IProfileRepository,
  type IResumeRepository,
  type PreferenceUpdateProposal,
  type UUID,
} from '@jobs1111/shared-types';
import type { DailyLimitService } from './DailyLimitService.js';
import type { ProfileService } from './ProfileService.js';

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
    private readonly profileService?: ProfileService,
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

  /**
   * Parses natural-language preference updates (roles, locations, salary,
   * employment type, experience level, min match score, notice period)
   * without applying until the user confirms.
   */
  public parsePreferenceInstruction(text: string): PreferenceUpdateProposal | null {
    const lower = text.toLowerCase();
    const isInstruction =
      /(add|change|update|set|prefer|looking for|target|switch|modify|expect)/i.test(lower);
    if (!isInstruction) return null;

    const allKnownRoles = Object.values(CSE_ROLE_CATEGORIES).flat();
    const matchedRoles = allKnownRoles.filter((r) => lower.includes(r.toLowerCase()));
    const matchedLocations = SUGGESTED_LOCATIONS.filter((l) => lower.includes(l.toLowerCase()));
    const matchedEmp = EMPLOYMENT_TYPE_OPTIONS.filter((e) => lower.includes(e.toLowerCase()));
    const matchedExp = EXPERIENCE_LEVEL_OPTIONS.find((e) => lower.includes(e.toLowerCase()));
    const matchedSalary = FULLTIME_SALARY_RANGES.find((s) => lower.includes(s.toLowerCase()));
    const scoreMatch = lower.match(/(?:minimum|min)\s*(?:match)?\s*(?:score)?\s*(?:to|of|=)?\s*(\d{2,3})\s*%?/);
    const noticeMatch = lower.match(/notice\s*period\s*(?:to|of|is|=)?\s*(\d+)\s*days?/);

    if (
      matchedRoles.length === 0 &&
      matchedLocations.length === 0 &&
      matchedEmp.length === 0 &&
      !matchedExp &&
      !matchedSalary &&
      !scoreMatch &&
      !noticeMatch
    ) {
      return null;
    }

    const parts: string[] = [];
    if (matchedRoles.length) parts.push(`Roles: ${matchedRoles.join(', ')}`);
    if (matchedLocations.length) parts.push(`Locations: ${matchedLocations.join(', ')}`);
    if (matchedEmp.length) parts.push(`Employment: ${matchedEmp.join(', ')}`);
    if (matchedExp) parts.push(`Experience: ${matchedExp}`);
    if (matchedSalary) parts.push(`Salary: ${matchedSalary}`);
    if (scoreMatch?.[1]) parts.push(`Minimum Match Score: ${Math.min(100, Number(scoreMatch[1]))}%`);
    if (noticeMatch?.[1]) parts.push(`Notice Period: ${noticeMatch[1]} days`);

    return {
      ...(matchedRoles.length ? { roles: matchedRoles } : {}),
      ...(matchedLocations.length ? { locations: matchedLocations } : {}),
      ...(matchedEmp.length ? { employmentTypes: matchedEmp } : {}),
      ...(matchedExp ? { experienceLevel: matchedExp } : {}),
      ...(matchedSalary ? { fullTimeSalaryRange: matchedSalary } : {}),
      ...(scoreMatch?.[1] ? { minimumMatchScore: Math.min(100, Number(scoreMatch[1])) } : {}),
      ...(noticeMatch?.[1] ? { noticePeriodLabel: `${noticeMatch[1]} days` } : {}),
      summary: parts.join(' • '),
    };
  }

  public async applyConfirmedPreferenceUpdate(
    userId: UUID,
    proposal: PreferenceUpdateProposal,
  ): Promise<void> {
    if (!this.profileService) return;
    const existing = await this.profileService.getPreferences(userId);

    const merge = (a: string[] = [], b: string[] = []) => Array.from(new Set([...a, ...b]));
    await this.profileService.savePreferences(userId, {
      roles: proposal.roles ? merge(existing?.roles, proposal.roles) : existing?.roles ?? [],
      locations: proposal.locations ? merge(existing?.locations, proposal.locations) : existing?.locations ?? [],
      employmentTypes: proposal.employmentTypes
        ? merge(existing?.employmentTypes, proposal.employmentTypes)
        : existing?.employmentTypes ?? [],
      experienceLevel: proposal.experienceLevel ?? existing?.experienceLevel ?? 'Fresher',
      fullTimeSalaryRange: proposal.fullTimeSalaryRange ?? existing?.fullTimeSalaryRange ?? null,
      minimumMatchScore: proposal.minimumMatchScore ?? existing?.minimumMatchScore ?? 65,
    });

    if (proposal.noticePeriodLabel) {
      const days = Number(proposal.noticePeriodLabel.match(/\d+/)?.[0] ?? 0);
      await this.profileService.updateProfile({
        userId,
        noticePeriodDays: days,
        noticePeriodLabel: proposal.noticePeriodLabel,
      });
    }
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
        content: 'Sambo is now active again and ready to evaluate opportunities against your profile.',
      });
    }

    const proposal = this.parsePreferenceInstruction(trimmed);
    if (proposal) {
      return this.agentRepo.appendMessage({
        conversationId: convId,
        userId,
        role: 'assistant',
        content: `I prepared the following preference update based on your instruction:\n${proposal.summary}\n\nClick "Confirm & Save Preferences" below to apply these changes.`,
        metadata: { preferenceProposal: proposal },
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
