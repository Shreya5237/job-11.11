import { describe, expect, it } from 'vitest';
import { LinkedInPlatformProvider } from '@jobs1111/shared-utils';
import { LocalHeuristicAIProvider } from '../../apps/web/src/integrations/ai/LocalHeuristicAIProvider.js';
import {
  LocalAgentRepository,
  LocalApplicationRepository,
  LocalExtensionRepository,
  LocalJobRepository,
  LocalNotificationRepository,
  LocalProfileRepository,
  LocalResumeRepository,
  LocalStoreContext,
} from '../../apps/web/src/repositories/local/LocalStoreRepositories.js';
import { DailyLimitService } from '../../apps/web/src/services/DailyLimitService.js';
import { NotificationService } from '../../apps/web/src/services/NotificationService.js';
import { JobDiscoveryService } from '../../apps/web/src/services/JobDiscoveryService.js';
import { ApplicationService } from '../../apps/web/src/services/ApplicationService.js';
import { AgentContextBuilder, SamboAgentService } from '../../apps/web/src/services/SamboAgentService.js';
import { LinkedInIntegrationService } from '../../apps/web/src/services/LinkedInIntegrationService.js';

describe('LinkedIn Integration & Grounded Sambo AI Agent', () => {
  const userId = '22222222-2222-4222-8222-222222222222';

  it('normalizes LinkedIn URLs and extracts job IDs accurately', () => {
    const provider = new LinkedInPlatformProvider();
    expect(provider.isSupportedJobPage('https://www.linkedin.com/jobs/view/3987654321/?trk=foo')).toBe(true);
    expect(provider.isSupportedJobPage('https://www.indeed.com/viewjob?jk=123')).toBe(false);
    expect(provider.extractExternalJobId('https://www.linkedin.com/jobs/search/?currentJobId=4123456789')).toBe('4123456789');
    expect(provider.normalizeJobUrl('https://www.linkedin.com/jobs/view/3987654321/?ref=abc')).toBe(
      'https://www.linkedin.com/jobs/view/3987654321/',
    );
  });

  it('grounds Sambo AI answers in actual repository records and supports Pause/Resume commands', async () => {
    const ctx = new LocalStoreContext({ persistToStorage: false });
    const profileRepo = new LocalProfileRepository(ctx);
    const resumeRepo = new LocalResumeRepository(ctx);
    const jobRepo = new LocalJobRepository(ctx);
    const appRepo = new LocalApplicationRepository(ctx);
    const agentRepo = new LocalAgentRepository(ctx);
    const notifRepo = new LocalNotificationRepository(ctx);
    const extRepo = new LocalExtensionRepository(ctx);

    const dailyLimitService = new DailyLimitService(appRepo);
    const notificationService = new NotificationService(notifRepo);
    const discoveryService = new JobDiscoveryService(jobRepo, appRepo, new LinkedInPlatformProvider());
    const appService = new ApplicationService(appRepo, dailyLimitService, notificationService);
    const linkedInService = new LinkedInIntegrationService(extRepo, notificationService);
    const contextBuilder = new AgentContextBuilder(
      profileRepo,
      resumeRepo,
      jobRepo,
      appRepo,
      dailyLimitService,
      agentRepo,
    );
    const sambo = new SamboAgentService(agentRepo, contextBuilder, new LocalHeuristicAIProvider());

    // Record extension sync + 1 job + 1 application
    await linkedInService.updateConnectionState({
      userId,
      extensionVersion: '1.0.0',
      connectionState: 'LinkedIn Session Available',
      linkedinSessionDetected: true,
    });

    const job = await discoveryService.recordDiscoveredJob(userId, {
      externalJobId: '987654321',
      jobUrl: 'https://www.linkedin.com/jobs/view/987654321/',
      title: 'Backend Developer',
      company: 'Razorpay',
      location: 'Bangalore',
      employmentType: 'Full-time',
      workMode: 'Hybrid',
      experienceRequirements: '0-1 Years',
      salaryText: null,
      description: 'Java and PostgreSQL backend engineering role.',
      requiredQualifications: ['B.Tech'],
      requiredTechnicalSkills: ['Java', 'PostgreSQL'],
      preferredSkills: [],
      responsibilities: [],
    });

    await appService.submitConfirmedApplication({
      userId,
      discoveredJobId: job.id,
      timezone: 'Asia/Kolkata',
    });

    const countAnswer = await sambo.askSambo(userId, 'Asia/Kolkata', 'How many applications have you submitted today?');
    expect(countAnswer.content).toContain('1 of 20');

    const companiesAnswer = await sambo.askSambo(userId, 'Asia/Kolkata', 'Which companies have I applied to?');
    expect(companiesAnswer.content).toContain('Razorpay');

    await sambo.askSambo(userId, 'Asia/Kolkata', 'Pause Sambo.');
    expect((await sambo.getSettings(userId)).status).toBe('paused');

    await sambo.askSambo(userId, 'Asia/Kolkata', 'Resume Sambo.');
    expect((await sambo.getSettings(userId)).status).toBe('active');
  });
});
