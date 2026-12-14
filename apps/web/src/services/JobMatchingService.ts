import type {
  AIModelProvider,
  DiscoveredJob,
  IAgentRepository,
  IApplicationRepository,
  IJobRepository,
  IProfileRepository,
  IResumeRepository,
  JobMatchResult,
  UUID,
} from '@jobs1111/shared-types';
import { aiMatchEvaluationSchema } from '@jobs1111/validation';
import { computeWeightedJobMatch } from '@jobs1111/shared-utils';
import type { NotificationService } from './NotificationService.js';

export class JobMatchingService {
  constructor(
    private readonly jobRepo: IJobRepository,
    private readonly profileRepo: IProfileRepository,
    private readonly resumeRepo: IResumeRepository,
    private readonly agentRepo: IAgentRepository,
    private readonly applicationRepo: IApplicationRepository,
    private readonly notificationService: NotificationService,
    private readonly aiProvider: AIModelProvider,
  ) {}

  public async evaluateJob(userId: UUID, job: DiscoveredJob): Promise<JobMatchResult> {
    const [resume, education, preferences, agentSettings] = await Promise.all([
      this.resumeRepo.getPrimaryResume(userId),
      this.profileRepo.getEducation(userId),
      this.profileRepo.getPreferences(userId),
      this.agentRepo.getSettings(userId),
    ]);

    const parsedResume = resume?.parsedData ?? {
      programmingLanguages: [],
      technicalSkills: [],
      frameworks: [],
      databases: [],
      tools: [],
      projects: [],
      internships: [],
      workExperience: [],
      certifications: [],
      achievements: [],
    };

    const effectivePrefs = preferences ?? {
      roles: [],
      customRoles: [],
      employmentTypes: [],
      experienceLevel: 'Fresher',
      locations: [],
      workPreferences: [],
      excludedCompanies: [],
    };

    // Deterministic weighted baseline (configurable weights)
    const deterministic = computeWeightedJobMatch({
      job,
      resume: parsedResume,
      education,
      preferences: effectivePrefs,
      weights: agentSettings.scoringWeights,
    });

    let finalEvaluation = deterministic;

    // Enrich with NVIDIA Nemotron when live provider is configured
    if (this.aiProvider.modelId !== 'local-deterministic-v1') {
      try {
        const { data } = await this.aiProvider.completeJson(
          {
            systemPrompt: 'Evaluate job compatibility strictly from provided resume and job description.',
            userPrompt: JSON.stringify({
              job: {
                title: job.title,
                company: job.company,
                location: job.location,
                employmentType: job.employmentType,
                description: job.description,
              },
              resumeSummary: {
                programmingLanguages: parsedResume.programmingLanguages,
                technicalSkills: parsedResume.technicalSkills,
                frameworks: parsedResume.frameworks,
                databases: parsedResume.databases,
                tools: parsedResume.tools,
                degree: parsedResume.degree,
              },
              preferencesSummary: effectivePrefs,
            }),
            schemaName: 'job_evaluation',
          },
          (raw) => {
            const payload = (raw as { evaluation?: unknown })?.evaluation ?? raw;
            return aiMatchEvaluationSchema.parse(payload);
          },
        );
        finalEvaluation = {
          ...deterministic,
          ...data,
        };
      } catch {
        // Safe fallback to deterministic scoring if external AI endpoint fails or times out
      }
    }

    const saved = await this.jobRepo.saveMatchResult({
      userId,
      discoveredJobId: job.id,
      ...finalEvaluation,
    });

    await this.applicationRepo.recordEvent({
      userId,
      discoveredJobId: job.id,
      eventType: 'match_generated',
      title: `Match score ${saved.matchScore}% (${saved.classification})`,
      description: `${job.title} at ${job.company}`,
    });

    if (saved.matchScore >= 80) {
      await this.notificationService.send({
        userId,
        type: 'high_match_job',
        title: `Strong Match Found (${saved.matchScore}%)`,
        message: `${job.title} at ${job.company} matches your profile.`,
        actionUrl: '/discover',
      });
    }

    return saved;
  }
}
