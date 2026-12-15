import type {
  AIModelProvider,
  ATSProviderName,
  DiscoveredJob,
  IApplicationRepository,
  IExtensionRepository,
  IPortalConnectionRepository,
  IProfileRepository,
  IResumeRepository,
  ISubmissionRepository,
  JobMatchResult,
  PreparedApplication,
  ScreeningQuestionAnswer,
  SubmissionMode,
  SubmissionPipelineStatus,
  UUID,
} from '@jobs1111/shared-types';
import { SubmissionPolicyEngine } from './SubmissionPolicyEngine.js';
import { ATSConnectorRegistry } from './ats/ATSConnectors.js';
import { CoverLetterGenerator, ScreeningAnswerGenerator } from './ai/SharedAIServices.js';
import { computeApprovalContentHash } from './approvalHash.js';

export interface PrepareApplicationOptions {
  userId: UUID;
  job: DiscoveredJob;
  match?: JobMatchResult | null;
  recipientEmail?: string | null;
  atsProvider?: ATSProviderName | null;
  atsBoardToken?: string | null;
  atsJobId?: string | null;
  captchaDetected?: boolean;
  submissionRestrictions?: string[];
  customQuestions?: Array<{
    questionId: string;
    question: string;
    required?: boolean;
    fieldType?: ScreeningQuestionAnswer['fieldType'];
    options?: string[];
  }>;
  resumeOverrideId?: UUID | null;
}

export class ApplicationPrepService {
  private readonly coverLetterGenerator: CoverLetterGenerator;
  private readonly screeningAnswerGenerator: ScreeningAnswerGenerator;

  constructor(
    private readonly submissionRepo: ISubmissionRepository,
    private readonly profileRepo: IProfileRepository,
    private readonly resumeRepo: IResumeRepository,
    private readonly applicationRepo: IApplicationRepository,
    private readonly extensionRepo: IExtensionRepository,
    private readonly policyEngine: SubmissionPolicyEngine,
    private readonly atsRegistry: ATSConnectorRegistry,
    aiProvider: AIModelProvider,
    private readonly portalConnectionRepo?: IPortalConnectionRepository,
  ) {
    this.coverLetterGenerator = new CoverLetterGenerator(aiProvider);
    this.screeningAnswerGenerator = new ScreeningAnswerGenerator(aiProvider);
  }

  public async prepareApplication(opts: PrepareApplicationOptions): Promise<PreparedApplication> {
    const [profile, primaryResume, allResumes, education, atsList, emailConn, extConn, existingApps, portalConn] =
      await Promise.all([
        this.profileRepo.getProfile(opts.userId),
        this.resumeRepo.getPrimaryResume(opts.userId),
        this.resumeRepo.listResumes(opts.userId),
        this.profileRepo.getEducation(opts.userId),
        this.submissionRepo.listATSIntegrations(opts.userId),
        this.submissionRepo.getEmailConnection(opts.userId),
        this.extensionRepo.getConnection(opts.userId),
        this.applicationRepo.listApplications(opts.userId),
        this.portalConnectionRepo
          ? this.portalConnectionRepo.getPortalConnection(opts.userId, opts.job.platform)
          : Promise.resolve(null),
      ]);

    const resume =
      (opts.resumeOverrideId ? allResumes.find((r) => r.id === opts.resumeOverrideId) : null) ??
      allResumes.find((r) => r.targetJobId === opts.job.id && r.userApproved) ??
      primaryResume;

    const isDuplicate = existingApps.some(
      (a) =>
        (a.discoveredJobId === opts.job.id || a.externalJobId === opts.job.externalJobId) &&
        a.status !== 'Failed' &&
        a.status !== 'Withdrawn',
    );

    // Detect ATS from URL or explicit option
    const detectedAts = this.atsRegistry.detectATSFromUrl(opts.job.jobUrl);
    const atsProvider = opts.atsProvider ?? detectedAts?.provider ?? null;
    const atsBoardToken = opts.atsBoardToken ?? detectedAts?.boardToken ?? null;
    const atsJobId = opts.atsJobId ?? detectedAts?.jobId ?? null;
    const atsIntegration = atsProvider ? atsList.find((i) => i.provider === atsProvider) : undefined;

    // Determine integration type for Policy Engine
    let integrationType: 'ats_api' | 'email' | 'browser_extension' | 'external_portal' =
      'browser_extension';
    let permissionStatus: 'granted' | 'missing' | 'denied' = 'missing';
    let authenticationStatus: 'authenticated' | 'unauthenticated' | 'expired' = 'unauthenticated';

    if (atsProvider) {
      integrationType = 'ats_api';
      permissionStatus = atsIntegration?.permissionGranted ? 'granted' : 'missing';
      authenticationStatus =
        atsIntegration?.authStatus === 'authorized'
          ? 'authenticated'
          : atsIntegration?.authStatus === 'expired'
            ? 'expired'
            : 'unauthenticated';
    } else if (opts.recipientEmail) {
      integrationType = 'email';
      permissionStatus = 'granted';
      authenticationStatus = emailConn?.oauthConnected ? 'authenticated' : 'unauthenticated';
    } else if (opts.job.platform === 'linkedin') {
      integrationType = 'browser_extension';
      permissionStatus = extConn && extConn.connectionState !== 'Disconnected' ? 'granted' : 'missing';
      authenticationStatus = extConn?.linkedinSessionDetected ? 'authenticated' : 'unauthenticated';
    } else if (opts.job.platform === 'naukri') {
      if (opts.job.applicationType === 'external_ats' || opts.job.applicationType === 'manual') {
        integrationType = 'external_portal';
      } else {
        integrationType = 'browser_extension';
        const extGranted = extConn && extConn.connectionState !== 'Disconnected';
        const portalConnected = portalConn?.connectionStatus === 'connected';
        permissionStatus = extGranted || portalConnected ? 'granted' : 'missing';
        authenticationStatus = portalConnected
          ? 'authenticated'
          : portalConn?.connectionStatus === 'session_expired'
            ? 'expired'
            : 'unauthenticated';
      }
    } else {
      integrationType = 'external_portal';
    }

    const policyResult = this.policyEngine.evaluate({
      platform: opts.job.platform,
      integrationType,
      permissionStatus,
      authenticationStatus,
      submissionRestrictions: opts.submissionRestrictions ?? [],
      requireUserConfirmation: true,
      captchaOrChallengeDetected: Boolean(opts.captchaDetected),
      atsProvider: atsProvider ?? undefined,
      hasAtsCredentials: Boolean(atsIntegration?.hasSubmissionCredentials),
      hasRecipientEmail: Boolean(opts.recipientEmail),
      hasOAuthEmailSession: Boolean(emailConn?.oauthConnected),
    });

    const submissionMethod: SubmissionMode =
      policyResult.decision === 'API_SUBMISSION_ALLOWED'
        ? 'ats_api'
        : policyResult.decision === 'EMAIL_APPROVAL_REQUIRED'
          ? 'email'
          : policyResult.decision === 'BROWSER_ASSISTED_ONLY'
            ? 'browser_assisted'
            : 'manual_handoff';

    const missingFields: string[] = [];
    if (!profile?.fullName?.trim()) missingFields.push('Full Name');
    if (!profile?.email?.trim()) missingFields.push('Email Address');
    if (!resume) missingFields.push('Primary Resume PDF');

    const [coverResult, answerResult] = await Promise.all([
      this.coverLetterGenerator.generate({
        profile,
        resume,
        education,
        job: opts.job,
      }),
      this.screeningAnswerGenerator.generate({
        profile,
        resume,
        education,
        job: opts.job,
        customQuestions: opts.customQuestions,
      }),
    ]);

    let pipelineStatus: SubmissionPipelineStatus = 'PENDING_APPROVAL';
    if (isDuplicate) {
      pipelineStatus = 'DUPLICATE';
    } else if (policyResult.decision === 'BLOCKED') {
      pipelineStatus = 'BLOCKED';
    } else if (policyResult.decision === 'MANUAL_HANDOFF_REQUIRED') {
      pipelineStatus = 'MANUAL_HANDOFF';
    }

    const emailSubject = opts.recipientEmail
      ? `Application for ${opts.job.title} — ${opts.job.company}`
      : null;

    const contentHash = computeApprovalContentHash({
      resumeId: resume?.id ?? null,
      submissionMethod,
      recipientEmail: opts.recipientEmail ?? null,
      emailSubject,
      generatedCoverLetter: coverResult.coverLetter,
      screeningAnswers: answerResult.answers,
    });

    const saved = await this.submissionRepo.upsertPreparedApplication({
      userId: opts.userId,
      discoveredJobId: opts.job.id,
      resumeId: resume?.id ?? null,
      company: opts.job.company,
      jobTitle: opts.job.title,
      jobDescription: opts.job.description,
      jobUrl: opts.job.jobUrl,
      eligibilityScore: opts.match?.matchScore ?? 0,
      submissionMethod,
      policyDecision: policyResult.decision,
      pipelineStatus,
      generatedCoverLetter: coverResult.coverLetter,
      screeningAnswers: answerResult.answers,
      missingFields,
      atsProvider,
      atsBoardToken,
      atsJobId,
      recipientEmail: opts.recipientEmail ?? null,
      emailSubject,
      emailDeliveryStatus: 'none',
      idempotencyKey: `${opts.userId}:${opts.job.id}`,
      contentHash,
      modelIdentifier: coverResult.modelIdentifier,
      generationMetadata: {
        ...coverResult.generationMetadata,
        answerModelIdentifier: answerResult.modelIdentifier,
        policyVersion: policyResult.policyVersion,
      },
      approvedAt: null,
      submittedAt: null,
      failureReason: policyResult.decision === 'BLOCKED' ? policyResult.reasons.join(' ') : null,
    });

    await this.submissionRepo.recordSubmissionAudit({
      userId: opts.userId,
      preparedApplicationId: saved.id,
      discoveredJobId: opts.job.id,
      policyDecision: policyResult.decision,
      submissionMethod,
      pipelineStatus: saved.pipelineStatus,
      actor: 'sambo',
      details: {
        policyVersion: policyResult.policyVersion,
        reasons: policyResult.reasons,
        missingFields,
        eligibilityScore: saved.eligibilityScore,
        contentHash,
      },
    });

    return saved;
  }
}
