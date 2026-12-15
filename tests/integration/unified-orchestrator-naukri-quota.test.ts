import { describe, expect, it } from 'vitest';
import { PlatformProviderRegistry } from '@jobs1111/shared-utils';
import type { AIModelProvider } from '@jobs1111/shared-types';
import {
  LocalApplicationRepository,
  LocalExtensionRepository,
  LocalJobRepository,
  LocalNotificationRepository,
  LocalPortalConnectionRepository,
  LocalProfileRepository,
  LocalResumeRepository,
  LocalStoreContext,
  LocalSubmissionRepository,
} from '../../apps/web/src/repositories/local/LocalStoreRepositories';
import { DailyLimitService } from '../../apps/web/src/services/DailyLimitService';
import { ApplicationService } from '../../apps/web/src/services/ApplicationService';
import { NotificationService } from '../../apps/web/src/services/NotificationService';
import { JobDiscoveryService } from '../../apps/web/src/services/JobDiscoveryService';
import { SubmissionPolicyEngine } from '../../apps/web/src/services/SubmissionPolicyEngine';
import { ATSConnectorRegistry, type ATSDispatcherFn } from '../../apps/web/src/services/ats/ATSConnectors';
import { EmailApplicationService } from '../../apps/web/src/services/EmailApplicationService';
import { ApplicationPrepService } from '../../apps/web/src/services/ApplicationPrepService';
import { SubmissionRouter } from '../../apps/web/src/services/SubmissionRouter';
import { LinkedInIntegrationService } from '../../apps/web/src/services/LinkedInIntegrationService';
import { LinkedInAgent } from '../../apps/web/src/agents/linkedin/LinkedInAgent';
import { NaukriAgent } from '../../apps/web/src/agents/naukri/NaukriAgent';
import { AgentOrchestrator } from '../../apps/web/src/agents/AgentOrchestrator';

function setupOrchestratorHarness(options?: { atsDispatcher?: ATSDispatcherFn }) {
  const ctx = new LocalStoreContext(undefined, () => new Date('2026-12-15T10:00:00.000Z'));
  const profileRepo = new LocalProfileRepository(ctx);
  const resumeRepo = new LocalResumeRepository(ctx);
  const jobRepo = new LocalJobRepository(ctx);
  const appRepo = new LocalApplicationRepository(ctx);
  const notifRepo = new LocalNotificationRepository(ctx);
  const extRepo = new LocalExtensionRepository(ctx);
  const submissionRepo = new LocalSubmissionRepository(ctx);
  const portalConnRepo = new LocalPortalConnectionRepository(ctx);

  const aiProvider: AIModelProvider = {
    modelId: 'local-deterministic-v1',
    async complete() {
      return { model: 'local-deterministic-v1', content: '{}' };
    },
  };

  const notifService = new NotificationService(notifRepo);
  const dailyLimitService = new DailyLimitService(appRepo);
  const appService = new ApplicationService(appRepo, dailyLimitService, notifService);
  const discoveryService = new JobDiscoveryService(jobRepo, appRepo, new PlatformProviderRegistry());
  const policyEngine = new SubmissionPolicyEngine();
  const atsRegistry = new ATSConnectorRegistry(
    null,
    options?.atsDispatcher ?? (async () => ({ verifiedSubmitted: true, confirmationId: 'ats-ok-1' })),
  );
  const emailService = new EmailApplicationService(submissionRepo, null);
  const linkedInService = new LinkedInIntegrationService(extRepo, notifService);

  const prepService = new ApplicationPrepService(
    submissionRepo,
    profileRepo,
    resumeRepo,
    appRepo,
    extRepo,
    policyEngine,
    atsRegistry,
    aiProvider,
    portalConnRepo,
  );
  const router = new SubmissionRouter(
    submissionRepo,
    profileRepo,
    resumeRepo,
    appService,
    notifService,
    policyEngine,
    atsRegistry,
    emailService,
    dailyLimitService,
  );

  const linkedInAgent = new LinkedInAgent(
    discoveryService,
    prepService,
    router,
    linkedInService,
    extRepo,
    appRepo,
    policyEngine,
    portalConnRepo,
  );
  const naukriAgent = new NaukriAgent(
    discoveryService,
    prepService,
    router,
    profileRepo,
    resumeRepo,
    extRepo,
    appRepo,
    policyEngine,
    aiProvider,
    portalConnRepo,
  );
  const orchestrator = new AgentOrchestrator([linkedInAgent, naukriAgent]);

  return {
    ctx,
    userId: 'user-unified-1',
    profileRepo,
    resumeRepo,
    extRepo,
    portalConnRepo,
    dailyLimitService,
    submissionRepo,
    atsRegistry,
    prepService,
    router,
    linkedInAgent,
    naukriAgent,
    orchestrator,
  };
}

describe('Unified LinkedIn + Naukri Orchestrator, Approval Hash, Uncertain Status & Concurrent Quota', () => {
  it('Scenarios 1, 2, 9, 13, 19, 20: orchestrates LinkedIn & Naukri agents, handles expired/CAPTCHA/external ATS cleanly', async () => {
    const h = setupOrchestratorHarness();

    await h.profileRepo.upsertProfile({
      userId: h.userId,
      fullName: 'Shreya R',
      email: 'shreya@example.edu',
      timezone: 'Asia/Kolkata',
    });
    await h.resumeRepo.saveResume({
      userId: h.userId,
      fileName: 'shreya.pdf',
      fileType: 'PDF',
      storagePath: 'user-unified-1/shreya.pdf',
      fileSizeBytes: 1000,
      parsedData: {
        programmingLanguages: ['TypeScript'],
        technicalSkills: ['REST API'],
        frameworks: ['React'],
        databases: ['PostgreSQL'],
        tools: ['Git'],
        projects: [],
        internships: [],
        workExperience: [],
        certifications: [],
        achievements: [],
      },
      isPrimary: true,
    });
    await h.extRepo.upsertConnection({
      userId: h.userId,
      extensionVersion: '1.0.0',
      connectionState: 'Connected',
      linkedinSessionDetected: true,
    });

    // Discover LinkedIn and Naukri jobs via AgentOrchestrator
    const [liJob] = await h.orchestrator.discoverJobs({
      userId: h.userId,
      portal: 'linkedin',
      rawJobs: [
        {
          externalJobId: 'li-101',
          jobUrl: 'https://www.linkedin.com/jobs/view/li-101/',
          title: 'Backend Engineer',
          company: 'Razorpay',
          location: 'Bangalore',
          description: 'TypeScript backend engineering role on LinkedIn.',
          requiredQualifications: [],
          requiredTechnicalSkills: ['TypeScript'],
          preferredSkills: [],
          responsibilities: [],
        },
      ],
    });

    const [nkNativeJob, nkExternalJob] = await h.orchestrator.discoverJobs({
      userId: h.userId,
      portal: 'naukri',
      rawJobs: [
        {
          externalJobId: 'nk-202',
          jobUrl: 'https://www.naukri.com/job-listings-sde-202',
          title: 'Software Developer',
          company: 'Zoho',
          location: 'Chennai',
          applicationType: 'browser_assisted',
          description: 'Full-stack TypeScript role on Naukri.',
          requiredQualifications: [],
          requiredTechnicalSkills: ['TypeScript'],
          preferredSkills: [],
          responsibilities: [],
        },
        {
          externalJobId: 'nk-303',
          jobUrl: 'https://www.naukri.com/job-listings-ext-303',
          title: 'Cloud Engineer',
          company: 'ExternalCorp',
          location: 'Hyderabad',
          applicationType: 'external_ats',
          description: 'External portal redirect job requiring manual handoff.',
          requiredQualifications: [],
          requiredTechnicalSkills: ['AWS'],
          preferredSkills: [],
          responsibilities: [],
        },
      ],
    });

    expect(liJob!.platform).toBe('linkedin');
    expect(nkNativeJob!.platform).toBe('naukri');

    // Scenario 9: External ATS redirect on Naukri -> MANUAL_HANDOFF_REQUIRED
    const extPrep = await h.orchestrator.prepareApplication({ userId: h.userId, job: nkExternalJob! });
    expect(extPrep.policyDecision).toBe('MANUAL_HANDOFF_REQUIRED');
    expect(extPrep.pipelineStatus).toBe('MANUAL_HANDOFF');

    // Native Naukri connected session -> BROWSER_ASSISTED_ONLY -> Verified on explicit confirm
    const nkPrep = await h.orchestrator.prepareApplication({ userId: h.userId, job: nkNativeJob! });
    expect(nkPrep.policyDecision).toBe('BROWSER_ASSISTED_ONLY');

    // Not verified before submission
    expect((await h.orchestrator.verifyApplication('naukri', h.userId, nkNativeJob!.id)).verifiedSubmitted).toBe(false);

    // Approve and confirm browser submit
    await h.router.approvePreparedApplication(h.userId, nkPrep.id);
    const submitOutcome = await h.orchestrator.executePermittedAction({
      userId: h.userId,
      portal: 'naukri',
      preparedId: nkPrep.id,
      timezone: 'Asia/Kolkata',
      browserSubmissionConfirmed: true,
    });
    expect(submitOutcome.submitted).toBe(true);
    expect((await h.orchestrator.verifyApplication('naukri', h.userId, nkNativeJob!.id)).verifiedSubmitted).toBe(true);

    // Scenario 19 & 20: CAPTCHA / Expired browser session safely stops Naukri agent
    const pausedStatus = await h.naukriAgent.stopSafely(h.userId, liJob!.id, {
      url: nkNativeJob!.jobUrl,
      reason: 'reCAPTCHA challenge detected during Naukri step',
      captchaDetected: true,
      sessionExpired: false,
      unsupportedRedirect: false,
    });
    expect(pausedStatus.connectionStatus).toBe('needs_attention');
    expect(pausedStatus.manualInterventionRequired).toBe(true);

    const expiredReport = await h.naukriAgent.markSessionStatus(h.userId, 'session_expired', 'Naukri login expired');
    expect(expiredReport.connectionStatus).toBe('session_expired');
  });

  it('invalidates prior approval when draft cover letter changes and handles uncertain submission reconciliation & concurrent 20-quota reservation', async () => {
    let shouldThrow = true;
    const h = setupOrchestratorHarness({
      atsDispatcher: async () => {
        if (shouldThrow) throw new Error('504 Gateway Timeout');
        return { verifiedSubmitted: true, confirmationId: 'gh-99' };
      },
    });

    await h.profileRepo.upsertProfile({
      userId: h.userId,
      fullName: 'Shreya R',
      email: 'shreya@example.edu',
      timezone: 'Asia/Kolkata',
    });
    await h.resumeRepo.saveResume({
      userId: h.userId,
      fileName: 'shreya.pdf',
      fileType: 'PDF',
      storagePath: 'user-unified-1/shreya.pdf',
      fileSizeBytes: 1000,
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
      isPrimary: true,
    });

    await h.submissionRepo.upsertATSIntegration(h.userId, {
      provider: 'greenhouse',
      boardToken: 'stripe',
      hasSubmissionCredentials: true,
      permissionGranted: true,
      authStatus: 'authorized',
      lastVerifiedAt: new Date().toISOString(),
    });

    const [atsJob] = await h.orchestrator.discoverJobs({
      userId: h.userId,
      portal: 'linkedin',
      rawJobs: [
        {
          externalJobId: 'gh-777',
          jobUrl: 'https://boards.greenhouse.io/stripe/jobs/777',
          title: 'Systems Engineer',
          company: 'Stripe',
          description: 'Authorized Greenhouse posting for Systems Engineer.',
          requiredQualifications: [],
          requiredTechnicalSkills: ['TypeScript'],
          preferredSkills: [],
          responsibilities: [],
        },
      ],
    });

    const prep = await h.orchestrator.prepareApplication({ userId: h.userId, job: atsJob! });
    await h.router.approvePreparedApplication(h.userId, prep.id);

    // Content-hash invalidation on material edit
    const editRes = await h.router.updatePreparedDraft(h.userId, prep.id, {
      generatedCoverLetter: 'Edited cover letter text after prior approval.',
    });
    expect(editRes.approvalInvalidated).toBe(true);
    expect(editRes.prepared.approvedAt).toBeNull();
    expect(editRes.prepared.pipelineStatus).toBe('PENDING_APPROVAL');

    // Re-approve and hit uncertain network timeout (Scenario 15)
    await h.router.approvePreparedApplication(h.userId, prep.id);
    const uncertainOutcome = await h.router.dispatchSubmission(h.userId, prep.id, 'Asia/Kolkata');
    expect(uncertainOutcome.submitted).toBe(false);
    expect(uncertainOutcome.uncertain).toBe(true);
    expect(uncertainOutcome.prepared.pipelineStatus).toBe('SUBMITTING');

    // Uncertain slot reduces remaining quota by 1 until reconciled (never blind-retried!)
    expect(await h.dailyLimitService.getRemainingCount(h.userId, 'Asia/Kolkata')).toBe(19);

    // Reconcile as not submitted -> slot released -> 20 remaining again (Scenario 14/15)
    const reconciled = await h.router.reconcileUncertainSubmission(
      h.userId,
      prep.id,
      'Asia/Kolkata',
      'confirmed_not_submitted',
    );
    expect(reconciled.submitted).toBe(false);
    expect(reconciled.prepared.pipelineStatus).toBe('FAILED');
    expect(await h.dailyLimitService.getRemainingCount(h.userId, 'Asia/Kolkata')).toBe(20);

    // Scenario 16: Concurrent quota reservation across 25 mixed LinkedIn + Naukri jobs -> strictly 20 allowed
    const mixedJobs = await h.orchestrator.discoverJobs({
      userId: h.userId,
      portal: 'naukri',
      rawJobs: Array.from({ length: 25 }, (_, i) => ({
        externalJobId: `concurrent-${i}`,
        jobUrl: `https://www.naukri.com/job-listings-concurrent-${i}`,
        title: `SDE Role ${i}`,
        company: `Company ${i}`,
        description: `Concurrent quota test job ${i} with TypeScript.`,
        requiredQualifications: [],
        requiredTechnicalSkills: ['TypeScript'],
        preferredSkills: [],
        responsibilities: [],
      })),
    });

    const concurrentReservations = await Promise.all(
      mixedJobs.map((j) => h.dailyLimitService.reserveSlot(h.userId, j.id, 'Asia/Kolkata')),
    );
    const reservedCount = concurrentReservations.filter((r) => r.reserved).length;
    expect(reservedCount).toBe(20);
    expect(await h.dailyLimitService.getRemainingCount(h.userId, 'Asia/Kolkata')).toBe(0);
  });
});
