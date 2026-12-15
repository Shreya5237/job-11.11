import { describe, expect, it } from 'vitest';
import { PlatformProviderRegistry } from '@jobs1111/shared-utils';
import { LocalHeuristicAIProvider } from '../../apps/web/src/integrations/ai/LocalHeuristicAIProvider.js';
import {
  LocalApplicationRepository,
  LocalExtensionRepository,
  LocalJobRepository,
  LocalNotificationRepository,
  LocalProfileRepository,
  LocalResumeRepository,
  LocalStoreContext,
  LocalSubmissionRepository,
} from '../../apps/web/src/repositories/local/LocalStoreRepositories.js';
import { NotificationService } from '../../apps/web/src/services/NotificationService.js';
import { DailyLimitService } from '../../apps/web/src/services/DailyLimitService.js';
import { JobDiscoveryService } from '../../apps/web/src/services/JobDiscoveryService.js';
import { ApplicationService } from '../../apps/web/src/services/ApplicationService.js';
import { SubmissionPolicyEngine } from '../../apps/web/src/services/SubmissionPolicyEngine.js';
import { ATSConnectorRegistry, type ATSDispatcherFn } from '../../apps/web/src/services/ats/ATSConnectors.js';
import { EmailApplicationService, type EmailDispatcherFn } from '../../apps/web/src/services/EmailApplicationService.js';
import { ApplicationPrepService } from '../../apps/web/src/services/ApplicationPrepService.js';
import { SubmissionRouter } from '../../apps/web/src/services/SubmissionRouter.js';

describe('Hybrid Submission Router (Modes A, B, C, Failed, Duplicate, Blocked)', () => {
  const userId = '44444444-4444-4444-8444-444444444444';

  async function buildHybridHarness(options?: {
    atsDispatcher?: ATSDispatcherFn;
    emailDispatcher?: EmailDispatcherFn;
  }) {
    const ctx = new LocalStoreContext({ persistToStorage: false });
    const profileRepo = new LocalProfileRepository(ctx);
    const resumeRepo = new LocalResumeRepository(ctx);
    const jobRepo = new LocalJobRepository(ctx);
    const appRepo = new LocalApplicationRepository(ctx);
    const notifRepo = new LocalNotificationRepository(ctx);
    const extRepo = new LocalExtensionRepository(ctx);
    const submissionRepo = new LocalSubmissionRepository(ctx);
    const aiProvider = new LocalHeuristicAIProvider();

    await profileRepo.upsertProfile({
      userId,
      fullName: 'Shreya R',
      email: 'shreya@college.edu',
      phone: '+91 9876543210',
      timezone: 'Asia/Kolkata',
      noticePeriodLabel: 'Immediate',
    });

    await resumeRepo.saveResume({
      userId,
      fileName: 'shreya_resume.pdf',
      fileType: 'PDF',
      storagePath: `${userId}/shreya_resume.pdf`,
      fileSizeBytes: 2048,
      parsedData: {
        programmingLanguages: ['Java', 'TypeScript'],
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

    const notificationService = new NotificationService(notifRepo);
    const dailyLimitService = new DailyLimitService(appRepo);
    const discoveryService = new JobDiscoveryService(jobRepo, appRepo, new PlatformProviderRegistry());
    const appService = new ApplicationService(appRepo, dailyLimitService, notificationService);
    const policyEngine = new SubmissionPolicyEngine();
    const atsRegistry = new ATSConnectorRegistry(
      null,
      options?.atsDispatcher ?? (async () => ({ verifiedSubmitted: true, confirmationId: 'ats-conf-1' })),
    );
    const emailService = new EmailApplicationService(
      submissionRepo,
      null,
      options?.emailDispatcher ??
        (async (p) => ({
          ok: true,
          deliveryStatus: p.mode === 'send' ? 'sent' : 'draft_created',
          messageId: `msg-${p.mode}`,
        })),
    );
    const prepService = new ApplicationPrepService(
      submissionRepo,
      profileRepo,
      resumeRepo,
      appRepo,
      extRepo,
      policyEngine,
      atsRegistry,
      aiProvider,
    );
    const router = new SubmissionRouter(
      submissionRepo,
      profileRepo,
      resumeRepo,
      appService,
      notificationService,
      policyEngine,
      atsRegistry,
      emailService,
    );

    return {
      discoveryService,
      prepService,
      router,
      emailService,
      submissionRepo,
      dailyLimitService,
      extRepo,
    };
  }

  it('Mode A: executes authorized ATS submission after Approval Center approval and records immutable audit trail', async () => {
    const h = await buildHybridHarness();
    await h.submissionRepo.upsertATSIntegration(userId, {
      provider: 'greenhouse',
      boardToken: 'stripe',
      hasSubmissionCredentials: true,
      permissionGranted: true,
      authStatus: 'authorized',
    });

    const job = await h.discoveryService.recordDiscoveredJob(userId, {
      externalJobId: 'gh-101',
      jobUrl: 'https://boards.greenhouse.io/stripe/jobs/101',
      title: 'Software Engineer',
      company: 'Stripe',
      location: 'Remote',
      employmentType: 'Full-time',
      description: 'Build reliable TypeScript and PostgreSQL systems.',
      requiredQualifications: [],
      requiredTechnicalSkills: ['TypeScript', 'PostgreSQL'],
      preferredSkills: [],
      responsibilities: [],
    });

    const prepared = await h.prepService.prepareApplication({
      userId,
      job,
      atsProvider: 'greenhouse',
      atsBoardToken: 'stripe',
      atsJobId: '101',
    });
    expect(prepared.policyDecision).toBe('API_SUBMISSION_ALLOWED');
    expect(prepared.pipelineStatus).toBe('PENDING_APPROVAL');

    // Cannot dispatch before explicit approval
    const unapproved = await h.router.dispatchSubmission(userId, prepared.id, 'Asia/Kolkata');
    expect(unapproved.submitted).toBe(false);

    await h.router.approvePreparedApplication(userId, prepared.id);
    const result = await h.router.dispatchSubmission(userId, prepared.id, 'Asia/Kolkata');
    expect(result.submitted).toBe(true);
    expect(result.prepared.pipelineStatus).toBe('SUBMITTED');
    expect((await h.dailyLimitService.getUsage(userId, 'Asia/Kolkata')).submittedCount).toBe(1);

    const audits = await h.submissionRepo.listSubmissionAudits(userId);
    expect(audits.some((a) => a.pipelineStatus === 'SUBMITTED')).toBe(true);
  });

  it('Mode A Failure: transitions to FAILED without incrementing 20/day counter', async () => {
    const h = await buildHybridHarness({
      atsDispatcher: async () => ({ verifiedSubmitted: false, failureReason: 'ATS rate limit HTTP 429' }),
    });
    await h.submissionRepo.upsertATSIntegration(userId, {
      provider: 'lever',
      boardToken: 'acme',
      hasSubmissionCredentials: true,
      permissionGranted: true,
      authStatus: 'authorized',
    });

    const job = await h.discoveryService.recordDiscoveredJob(userId, {
      externalJobId: 'lv-202',
      jobUrl: 'https://jobs.lever.co/acme/202',
      title: 'Backend Developer',
      company: 'Acme',
      location: 'Bangalore',
      employmentType: 'Full-time',
      description: 'Java backend role.',
      requiredQualifications: [],
      requiredTechnicalSkills: ['Java'],
      preferredSkills: [],
      responsibilities: [],
    });

    const prep = await h.prepService.prepareApplication({
      userId,
      job,
      atsProvider: 'lever',
      atsBoardToken: 'acme',
      atsJobId: '202',
    });
    await h.router.approvePreparedApplication(userId, prep.id);
    const res = await h.router.dispatchSubmission(userId, prep.id, 'Asia/Kolkata');

    expect(res.submitted).toBe(false);
    expect(res.prepared.pipelineStatus).toBe('FAILED');
    expect(res.prepared.failureReason).toContain('429');
    expect((await h.dailyLimitService.getUsage(userId, 'Asia/Kolkata')).submittedCount).toBe(0);
  });

  it('Mode B: creates Gmail draft by default and sends only after explicit approval', async () => {
    const h = await buildHybridHarness();
    await h.submissionRepo.upsertEmailConnection(userId, {
      provider: 'gmail',
      senderEmail: 'shreya@college.edu',
      oauthConnected: true,
      defaultCreateDraft: true,
    });

    const job = await h.discoveryService.recordDiscoveredJob(userId, {
      externalJobId: 'em-303',
      jobUrl: 'https://www.linkedin.com/jobs/view/303/',
      title: 'SDE Intern',
      company: 'StartupX',
      location: 'Chennai',
      employmentType: 'Internship',
      description: 'React and TypeScript internship.',
      requiredQualifications: [],
      requiredTechnicalSkills: ['React'],
      preferredSkills: [],
      responsibilities: [],
    });

    const prep = await h.prepService.prepareApplication({
      userId,
      job,
      recipientEmail: 'careers@startupx.io',
    });
    expect(prep.policyDecision).toBe('EMAIL_APPROVAL_REQUIRED');

    const drafted = await h.emailService.createDraft(userId, prep);
    expect(drafted.emailDeliveryStatus).toBe('draft_created');

    // Sending without approval fails
    const unapprovedSend = await h.emailService.sendApprovedEmail(userId, drafted);
    expect(unapprovedSend.sent).toBe(false);

    await h.router.approvePreparedApplication(userId, drafted.id);
    const dispatched = await h.router.dispatchSubmission(userId, drafted.id, 'Asia/Kolkata');
    expect(dispatched.submitted).toBe(true);
    expect(dispatched.prepared.emailDeliveryStatus).toBe('sent');
    expect(dispatched.prepared.pipelineStatus).toBe('SUBMITTED');
  });

  it('Mode C: holds LinkedIn browser-assisted packet until user browser submit is confirmed', async () => {
    const h = await buildHybridHarness();
    await h.extRepo.upsertConnection({
      userId,
      extensionVersion: '1.0.0',
      connectionState: 'LinkedIn Session Available',
      linkedinSessionDetected: true,
      lastSyncAt: new Date().toISOString(),
    });

    const job = await h.discoveryService.recordDiscoveredJob(userId, {
      externalJobId: 'li-404',
      jobUrl: 'https://www.linkedin.com/jobs/view/404/',
      title: 'Full Stack Developer',
      company: 'PayPal',
      location: 'Chennai',
      employmentType: 'Full-time',
      description: 'Java and React role.',
      requiredQualifications: [],
      requiredTechnicalSkills: ['Java', 'React'],
      preferredSkills: [],
      responsibilities: [],
    });

    const prep = await h.prepService.prepareApplication({ userId, job });
    expect(prep.policyDecision).toBe('BROWSER_ASSISTED_ONLY');
    await h.router.approvePreparedApplication(userId, prep.id);

    const beforeConfirm = await h.router.dispatchSubmission(userId, prep.id, 'Asia/Kolkata', {
      browserSubmissionConfirmed: false,
    });
    expect(beforeConfirm.submitted).toBe(false);
    expect(beforeConfirm.prepared.pipelineStatus).toBe('READY_TO_SUBMIT');

    const afterConfirm = await h.router.dispatchSubmission(userId, prep.id, 'Asia/Kolkata', {
      browserSubmissionConfirmed: true,
    });
    expect(afterConfirm.submitted).toBe(true);
    expect(afterConfirm.prepared.pipelineStatus).toBe('SUBMITTED');
  });

  it('Blocked & Duplicate: prevents approval/dispatch for BLOCKED and rejects duplicate applications', async () => {
    const h = await buildHybridHarness();

    const blockedJob = await h.discoveryService.recordDiscoveredJob(userId, {
      externalJobId: 'blk-505',
      jobUrl: 'https://www.linkedin.com/jobs/view/505/',
      title: 'Security Engineer',
      company: 'BlockedCo',
      location: 'Remote',
      employmentType: 'Full-time',
      description: 'Security role.',
      requiredQualifications: [],
      requiredTechnicalSkills: [],
      preferredSkills: [],
      responsibilities: [],
    });

    const blockedPrep = await h.prepService.prepareApplication({
      userId,
      job: blockedJob,
      captchaDetected: true,
    });
    expect(blockedPrep.policyDecision).toBe('BLOCKED');
    await expect(h.router.approvePreparedApplication(userId, blockedPrep.id)).rejects.toThrow(/blocked/i);

    const blockedDispatch = await h.router.dispatchSubmission(userId, blockedPrep.id, 'Asia/Kolkata');
    expect(blockedDispatch.submitted).toBe(false);

    // Duplicate detection test
    await h.submissionRepo.upsertATSIntegration(userId, {
      provider: 'ashby',
      boardToken: 'linear',
      hasSubmissionCredentials: true,
      permissionGranted: true,
      authStatus: 'authorized',
    });

    const ashbyJob = await h.discoveryService.recordDiscoveredJob(userId, {
      externalJobId: 'ash-606',
      jobUrl: 'https://jobs.ashbyhq.com/linear/606',
      title: 'Product Engineer',
      company: 'Linear',
      location: 'Remote',
      employmentType: 'Full-time',
      description: 'TypeScript engineer.',
      requiredQualifications: [],
      requiredTechnicalSkills: ['TypeScript'],
      preferredSkills: [],
      responsibilities: [],
    });

    const firstPrep = await h.prepService.prepareApplication({
      userId,
      job: ashbyJob,
      atsProvider: 'ashby',
      atsBoardToken: 'linear',
      atsJobId: '606',
    });
    await h.router.approvePreparedApplication(userId, firstPrep.id);
    expect((await h.router.dispatchSubmission(userId, firstPrep.id, 'Asia/Kolkata')).submitted).toBe(true);

    // Re-preparing the already-submitted job flags DUPLICATE
    const dupPrep = await h.prepService.prepareApplication({
      userId,
      job: ashbyJob,
      atsProvider: 'ashby',
      atsBoardToken: 'linear',
      atsJobId: '606',
    });
    expect(dupPrep.pipelineStatus).toBe('DUPLICATE');
    const dupDispatch = await h.router.dispatchSubmission(userId, dupPrep.id, 'Asia/Kolkata');
    expect(dupDispatch.submitted).toBe(false);
    expect((await h.dailyLimitService.getUsage(userId, 'Asia/Kolkata')).submittedCount).toBe(1);
  });
});
