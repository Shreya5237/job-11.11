import { describe, expect, it } from 'vitest';
import {
  DailyLimitReachedError,
  DuplicateApplicationError,
  LinkedInPlatformProvider,
} from '@jobs1111/shared-utils';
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
import { NotificationService } from '../../apps/web/src/services/NotificationService.js';
import { DailyLimitService } from '../../apps/web/src/services/DailyLimitService.js';
import { JobDiscoveryService } from '../../apps/web/src/services/JobDiscoveryService.js';
import { ApplicationService } from '../../apps/web/src/services/ApplicationService.js';

function createHarness(initialIso = '2026-12-14T18:00:00.000Z') {
  let currentNow = new Date(initialIso);
  const ctx = new LocalStoreContext({
    nowProvider: () => currentNow,
    persistToStorage: false,
  });

  const jobRepo = new LocalJobRepository(ctx);
  const appRepo = new LocalApplicationRepository(ctx);
  const notifRepo = new LocalNotificationRepository(ctx);
  const profileRepo = new LocalProfileRepository(ctx);
  const resumeRepo = new LocalResumeRepository(ctx);
  const agentRepo = new LocalAgentRepository(ctx);
  const extRepo = new LocalExtensionRepository(ctx);

  const notificationService = new NotificationService(notifRepo);
  const dailyLimitService = new DailyLimitService(appRepo);
  const jobDiscoveryService = new JobDiscoveryService(
    jobRepo,
    appRepo,
    new LinkedInPlatformProvider(),
  );
  const applicationService = new ApplicationService(
    appRepo,
    dailyLimitService,
    notificationService,
  );

  return {
    setNow: (iso: string) => {
      currentNow = new Date(iso);
    },
    ctx,
    profileRepo,
    resumeRepo,
    agentRepo,
    extRepo,
    notificationService,
    dailyLimitService,
    jobDiscoveryService,
    applicationService,
  };
}

describe('Daily Application Limit & Boundary Tests (Section 18)', () => {
  const userId = '11111111-1111-4111-8111-111111111111';

  async function seedJobs(h: ReturnType<typeof createHarness>, count: number, prefix = 'job') {
    const ids: string[] = [];
    for (let i = 1; i <= count; i++) {
      const job = await h.jobDiscoveryService.recordDiscoveredJob(userId, {
        externalJobId: `${prefix}-${1000 + i}`,
        jobUrl: `https://www.linkedin.com/jobs/view/${1000 + i}/`,
        title: `Software Engineer ${i}`,
        company: `TechCorp ${i}`,
        location: 'Chennai',
        employmentType: 'Full-time',
        workMode: 'Hybrid',
        experienceRequirements: '0-1 Years',
        salaryText: null,
        description: 'Build reliable backend microservices in TypeScript and PostgreSQL.',
        requiredQualifications: ['B.Tech'],
        requiredTechnicalSkills: ['TypeScript'],
        preferredSkills: [],
        responsibilities: [],
      });
      ids.push(job.id);
    }
    return ids;
  }

  it('handles 0, 1, 19, 20 applications and blocks the 21st application', async () => {
    const h = createHarness('2026-12-14T10:00:00+05:30');
    const jobIds = await seedJobs(h, 21);

    // 0 applications
    const zeroUsage = await h.dailyLimitService.getUsage(userId, 'Asia/Kolkata');
    expect(zeroUsage.submittedCount).toBe(0);
    expect(await h.dailyLimitService.getRemainingCount(userId, 'Asia/Kolkata')).toBe(20);

    // 1 application
    await h.applicationService.submitConfirmedApplication({
      userId,
      discoveredJobId: jobIds[0]!,
      timezone: 'Asia/Kolkata',
    });
    expect((await h.dailyLimitService.getUsage(userId, 'Asia/Kolkata')).submittedCount).toBe(1);

    // 2..19 applications
    for (let i = 1; i < 19; i++) {
      await h.applicationService.submitConfirmedApplication({
        userId,
        discoveredJobId: jobIds[i]!,
        timezone: 'Asia/Kolkata',
      });
    }
    expect((await h.dailyLimitService.getUsage(userId, 'Asia/Kolkata')).submittedCount).toBe(19);
    expect(await h.dailyLimitService.getRemainingCount(userId, 'Asia/Kolkata')).toBe(1);

    // 20th application succeeds
    await h.applicationService.submitConfirmedApplication({
      userId,
      discoveredJobId: jobIds[19]!,
      timezone: 'Asia/Kolkata',
    });
    expect((await h.dailyLimitService.getUsage(userId, 'Asia/Kolkata')).submittedCount).toBe(20);
    expect(await h.dailyLimitService.getRemainingCount(userId, 'Asia/Kolkata')).toBe(0);

    // 21st application is blocked
    await expect(
      h.applicationService.submitConfirmedApplication({
        userId,
        discoveredJobId: jobIds[20]!,
        timezone: 'Asia/Kolkata',
      }),
    ).rejects.toBeInstanceOf(DailyLimitReachedError);

    // Job discovery remains available even after limit is reached
    const extraJobs = await seedJobs(h, 1, 'extra');
    expect(extraJobs).toHaveLength(1);
  });

  it('resets counter at midnight local calendar day (NOT rolling 24h)', async () => {
    // 23:55 IST on Dec 14
    const h = createHarness('2026-12-14T23:55:00+05:30');
    const jobIds = await seedJobs(h, 21, 'midnight');

    for (let i = 0; i < 20; i++) {
      await h.applicationService.submitConfirmedApplication({
        userId,
        discoveredJobId: jobIds[i]!,
        timezone: 'Asia/Kolkata',
      });
    }

    expect((await h.dailyLimitService.getUsage(userId, 'Asia/Kolkata')).submittedCount).toBe(20);

    // Advance 6 minutes to 00:01 IST on Dec 15 (still < 10 minutes since applications!)
    h.setNow('2026-12-15T00:01:00+05:30');

    const dec15Usage = await h.dailyLimitService.getUsage(userId, 'Asia/Kolkata');
    expect(dec15Usage.usageDate).toBe('2026-12-15');
    expect(dec15Usage.submittedCount).toBe(0);

    const res = await h.applicationService.submitConfirmedApplication({
      userId,
      discoveredJobId: jobIds[20]!,
      timezone: 'Asia/Kolkata',
    });
    expect(res.accepted).toBe(true);
    expect(res.usage.submittedCount).toBe(1);
  });

  it('enforces atomic concurrency across 25 simultaneous submissions (strictly 20 succeed)', async () => {
    const h = createHarness('2026-12-14T12:00:00+05:30');
    const jobIds = await seedJobs(h, 25, 'concurrent');

    const results = await Promise.allSettled(
      jobIds.map((discoveredJobId) =>
        h.applicationService.submitConfirmedApplication({
          userId,
          discoveredJobId,
          timezone: 'Asia/Kolkata',
        }),
      ),
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(20);
    expect(rejected).toHaveLength(5);
    expect((await h.dailyLimitService.getUsage(userId, 'Asia/Kolkata')).submittedCount).toBe(20);
  });

  it('prevents duplicate job applications and does not decrement remaining quota', async () => {
    const h = createHarness('2026-12-14T14:00:00+05:30');
    const [jobId] = await seedJobs(h, 1, 'dup');

    await h.applicationService.submitConfirmedApplication({
      userId,
      discoveredJobId: jobId!,
      timezone: 'Asia/Kolkata',
    });

    await expect(
      h.applicationService.submitConfirmedApplication({
        userId,
        discoveredJobId: jobId!,
        timezone: 'Asia/Kolkata',
      }),
    ).rejects.toBeInstanceOf(DuplicateApplicationError);

    expect((await h.dailyLimitService.getUsage(userId, 'Asia/Kolkata')).submittedCount).toBe(1);
  });

  it('handles different user timezones and multiple devices sharing store state', async () => {
    // 2026-12-15 02:00 UTC => Dec 15 in Asia/Kolkata (07:30), Dec 14 in America/New_York (21:00)
    const h = createHarness('2026-12-15T02:00:00Z');
    const istUsage = await h.dailyLimitService.getUsage(userId, 'Asia/Kolkata');
    const nyUsage = await h.dailyLimitService.getUsage(userId, 'America/New_York');

    expect(istUsage.usageDate).toBe('2026-12-15');
    expect(nyUsage.usageDate).toBe('2026-12-14');

    // Second device / service instance pointing at the same store context sees exact same quota
    const device2DailyService = new DailyLimitService(new LocalApplicationRepository(h.ctx));
    const [jobId] = await seedJobs(h, 1, 'multidevice');
    await h.applicationService.submitConfirmedApplication({
      userId,
      discoveredJobId: jobId!,
      timezone: 'Asia/Kolkata',
    });

    expect((await device2DailyService.getUsage(userId, 'Asia/Kolkata')).submittedCount).toBe(1);
  });
});
