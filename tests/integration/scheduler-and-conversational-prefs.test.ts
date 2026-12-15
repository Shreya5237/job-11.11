import { describe, expect, it } from 'vitest';
import { PlatformProviderRegistry } from '@jobs1111/shared-utils';
import { LocalHeuristicAIProvider } from '../../apps/web/src/integrations/ai/LocalHeuristicAIProvider.js';
import {
  LocalAgentRepository,
  LocalApplicationRepository,
  LocalJobRepository,
  LocalNotificationRepository,
  LocalProfileRepository,
  LocalResumeRepository,
  LocalSchedulerRepository,
  LocalStoreContext,
} from '../../apps/web/src/repositories/local/LocalStoreRepositories.js';
import { ProfileService } from '../../apps/web/src/services/ProfileService.js';
import { NotificationService } from '../../apps/web/src/services/NotificationService.js';
import { DailyLimitService } from '../../apps/web/src/services/DailyLimitService.js';
import { JobDiscoveryService } from '../../apps/web/src/services/JobDiscoveryService.js';
import { JobMatchingService } from '../../apps/web/src/services/JobMatchingService.js';
import { ApplicationService } from '../../apps/web/src/services/ApplicationService.js';
import { AgentContextBuilder, SamboAgentService } from '../../apps/web/src/services/SamboAgentService.js';
import { SchedulerService } from '../../apps/web/src/services/SchedulerService.js';

describe('Scheduler, Conversational Preference Updates, Profile Records & Notes', () => {
  const userId = '33333333-3333-4333-8333-333333333333';

  function buildSuite() {
    const ctx = new LocalStoreContext({ persistToStorage: false });
    const profileRepo = new LocalProfileRepository(ctx);
    const resumeRepo = new LocalResumeRepository(ctx);
    const jobRepo = new LocalJobRepository(ctx);
    const appRepo = new LocalApplicationRepository(ctx);
    const agentRepo = new LocalAgentRepository(ctx);
    const notifRepo = new LocalNotificationRepository(ctx);
    const schedRepo = new LocalSchedulerRepository(ctx);
    const aiProvider = new LocalHeuristicAIProvider();

    const profileService = new ProfileService(profileRepo);
    const notificationService = new NotificationService(notifRepo);
    const dailyLimitService = new DailyLimitService(appRepo);
    const discoveryService = new JobDiscoveryService(jobRepo, appRepo, new PlatformProviderRegistry());
    const matchingService = new JobMatchingService(
      jobRepo,
      profileRepo,
      resumeRepo,
      agentRepo,
      appRepo,
      notificationService,
      aiProvider,
    );
    const appService = new ApplicationService(appRepo, dailyLimitService, notificationService);
    const contextBuilder = new AgentContextBuilder(
      profileRepo,
      resumeRepo,
      jobRepo,
      appRepo,
      dailyLimitService,
      agentRepo,
    );
    const sambo = new SamboAgentService(agentRepo, contextBuilder, aiProvider, profileService);
    const scheduler = new SchedulerService(
      schedRepo,
      jobRepo,
      agentRepo,
      matchingService,
      dailyLimitService,
      notificationService,
    );

    return { profileService, resumeRepo, discoveryService, appService, sambo, scheduler, notificationService };
  }

  it('parses conversational preference updates and persists them only when confirmed', async () => {
    const { sambo, profileService } = buildSuite();

    const msg = await sambo.askSambo(
      userId,
      'Asia/Kolkata',
      'Add Pune and Remote to my preferred locations and set minimum match score to 75%.',
    );
    const proposal = msg.metadata?.preferenceProposal as { locations?: string[]; minimumMatchScore?: number };
    expect(proposal).toBeDefined();
    expect(proposal.locations).toContain('Pune');
    expect(proposal.locations).toContain('Remote');
    expect(proposal.minimumMatchScore).toBe(75);

    // Not saved until confirmed
    expect(await profileService.getPreferences(userId)).toBeNull();

    // Confirm and verify persistence
    await sambo.applyConfirmedPreferenceUpdate(userId, msg.metadata!.preferenceProposal as never);
    const saved = await profileService.getPreferences(userId);
    expect(saved?.locations).toContain('Pune');
    expect(saved?.minimumMatchScore).toBe(75);
  });

  it('runs scheduled evaluation pass, shortlists matches, respects pause, and emits daily summary', async () => {
    const { profileService, resumeRepo, discoveryService, scheduler, sambo, notificationService } = buildSuite();

    await profileService.savePreferences(userId, {
      roles: ['Software Engineer'],
      locations: ['Bangalore'],
      employmentTypes: ['Full-time'],
      experienceLevel: 'Fresher',
    });

    await resumeRepo.saveResume({
      userId,
      fileName: 'v1.pdf',
      fileType: 'PDF',
      storagePath: 'local/v1.pdf',
      fileSizeBytes: 100,
      parsedData: {
        programmingLanguages: ['TypeScript'],
        technicalSkills: [],
        frameworks: ['React'],
        databases: [],
        tools: [],
        projects: [],
        internships: [],
        workExperience: [],
        certifications: [],
        achievements: [],
      },
      isPrimary: true,
    });

    await discoveryService.recordDiscoveredJob(userId, {
      platform: 'naukri',
      externalJobId: 'naukri-111',
      jobUrl: 'https://www.naukri.com/job-listings-sde-111',
      title: 'Software Engineer',
      company: 'Zoho',
      location: 'Bangalore',
      employmentType: 'Full-time',
      description: 'TypeScript React software engineer',
      requiredQualifications: [],
      requiredTechnicalSkills: ['TypeScript', 'React'],
      preferredSkills: [],
      responsibilities: [],
    });

    await scheduler.saveSchedule(userId, {
      enabled: true,
      cadence: 'daily',
      runTimeLocal: '09:00',
      timezone: 'Asia/Kolkata',
      locationFilters: ['Bangalore'],
      minMatchScore: 70,
      maxDailyLimit: 20,
    });

    const run = await scheduler.runEvaluationPass(userId, 'scheduled');
    expect(run.status).toBe('completed');
    expect(run.matchesFound).toBe(1);

    const jobs = await discoveryService.listJobs(userId);
    expect(jobs[0]?.isShortlisted).toBe(true);

    const notifs = await notificationService.list(userId);
    expect(notifs.some((n) => n.type === 'daily_summary')).toBe(true);

    // Pause Sambo and confirm scheduler skips
    await sambo.setAgentStatus(userId, 'paused');
    const pausedRun = await scheduler.runEvaluationPass(userId, 'scheduled');
    expect(pausedRun.status).toBe('paused');
  });

  it('supports multiple resume versions, profile records, and application notes/follow-ups', async () => {
    const { profileService, resumeRepo, discoveryService, appService } = buildSuite();

    const r1 = await resumeRepo.saveResume({
      userId,
      fileName: 'backend.pdf',
      fileType: 'PDF',
      storagePath: 'local/backend.pdf',
      fileSizeBytes: 100,
      parsedData: {
        programmingLanguages: ['Java'],
        technicalSkills: [],
        frameworks: [],
        databases: [],
        tools: [],
        projects: [],
        internships: [],
        workExperience: [],
        certifications: [],
        achievements: [],
      },
      isPrimary: true,
    });
    const r2 = await resumeRepo.saveResume({
      userId,
      fileName: 'fullstack.pdf',
      fileType: 'PDF',
      storagePath: 'local/fullstack.pdf',
      fileSizeBytes: 100,
      parsedData: {
        programmingLanguages: ['TypeScript'],
        technicalSkills: [],
        frameworks: [],
        databases: [],
        tools: [],
        projects: [],
        internships: [],
        workExperience: [],
        certifications: [],
        achievements: [],
      },
      isPrimary: false,
    });

    await resumeRepo.setPrimaryResume(userId, r2.id);
    expect((await resumeRepo.getPrimaryResume(userId))?.id).toBe(r2.id);
    expect(r1.id).not.toBe(r2.id);

    const exp = await profileService.addWorkExperience(userId, {
      company: 'Acme',
      roleTitle: 'SDE Intern',
      experienceType: 'Internship',
      isCurrent: false,
    });
    expect((await profileService.getWorkExperience(userId))[0]?.id).toBe(exp.id);

    const proj = await profileService.addProject(userId, {
      title: 'Distributed Cache',
      technologies: ['Go', 'Redis'],
    });
    expect((await profileService.getProjects(userId))[0]?.id).toBe(proj.id);

    const cert = await profileService.addCertification(userId, {
      name: 'AWS Cloud Practitioner',
      issuer: 'AWS',
    });
    expect((await profileService.getCertifications(userId))[0]?.id).toBe(cert.id);

    const job = await discoveryService.recordDiscoveredJob(userId, {
      platform: 'indeed',
      externalJobId: 'ind-999',
      jobUrl: 'https://in.indeed.com/viewjob?jk=ind999',
      title: 'Backend Developer',
      company: 'Cred',
      location: 'Bangalore',
      employmentType: 'Full-time',
      description: 'Java microservices developer role.',
      requiredQualifications: [],
      requiredTechnicalSkills: ['Java'],
      preferredSkills: [],
      responsibilities: [],
    });

    const sub = await appService.submitConfirmedApplication({
      userId,
      discoveredJobId: job.id,
      resumeId: r2.id,
      timezone: 'Asia/Kolkata',
    });

    const updated = await appService.updateDetails(userId, sub.application!.id, {
      notes: 'Follow up with HR after 5 days',
      followUpDate: '2026-12-20T00:00:00.000Z',
    });
    expect(updated.notes).toBe('Follow up with HR after 5 days');
    expect(updated.followUpDate).toBe('2026-12-20T00:00:00.000Z');
  });
});
