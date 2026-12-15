import type {
  AIModelProvider,
  DiscoveredJob,
  IApplicationRepository,
  IExtensionRepository,
  IPortalConnectionRepository,
  IProfileRepository,
  IResumeRepository,
  JobMatchResult,
  JobPlatform,
  PolicyDecision,
  PortalAgent,
  PortalAgentStatusReport,
  PortalCapability,
  PreparedApplication,
  SubmissionMode,
  UUID,
} from '@jobs1111/shared-types';
import type { ApplicationPrepService } from '../../services/ApplicationPrepService.js';
import type { JobDiscoveryService } from '../../services/JobDiscoveryService.js';
import type { SubmissionPolicyEngine } from '../../services/SubmissionPolicyEngine.js';
import type { SubmissionRouter } from '../../services/SubmissionRouter.js';
import { NaukriApplicationAssistant } from './NaukriApplicationAssistant.js';
import { NaukriJobDiscovery } from './NaukriJobDiscovery.js';
import { NaukriJobExtractor } from './NaukriJobExtractor.js';
import { NaukriPolicyAdapter } from './NaukriPolicyAdapter.js';
import { NaukriProfileManager } from './NaukriProfileManager.js';
import { NaukriQuestionnaire } from './NaukriQuestionnaire.js';
import { NaukriStatusVerifier } from './NaukriStatusVerifier.js';
import type { NaukriPageDiagnostics } from './types/naukriTypes.js';

const NAUKRI_CAPABILITIES: PortalCapability[] = [
  'session_detection',
  'permitted_discovery',
  'job_extraction',
  'native_form_prepare',
  'external_ats_detection',
  'questionnaire_prepare',
  'status_verification',
];

export class NaukriAgent implements PortalAgent {
  public readonly portal: JobPlatform = 'naukri';

  private readonly extractor: NaukriJobExtractor;
  private readonly policyAdapter: NaukriPolicyAdapter;
  private readonly discovery: NaukriJobDiscovery;
  private readonly profileManager: NaukriProfileManager;
  private readonly questionnaire: NaukriQuestionnaire;
  private readonly assistant: NaukriApplicationAssistant;
  private readonly verifier: NaukriStatusVerifier;

  constructor(
    discoveryService: JobDiscoveryService,
    private readonly prepService: ApplicationPrepService,
    submissionRouter: SubmissionRouter,
    profileRepo: IProfileRepository,
    resumeRepo: IResumeRepository,
    private readonly extensionRepo: IExtensionRepository,
    applicationRepo: IApplicationRepository,
    policyEngine: SubmissionPolicyEngine,
    aiProvider: AIModelProvider,
    private readonly portalConnectionRepo?: IPortalConnectionRepository,
  ) {
    this.extractor = new NaukriJobExtractor();
    this.policyAdapter = new NaukriPolicyAdapter(policyEngine);
    this.discovery = new NaukriJobDiscovery(discoveryService, this.extractor);
    this.profileManager = new NaukriProfileManager(profileRepo, resumeRepo);
    this.questionnaire = new NaukriQuestionnaire(this.profileManager, aiProvider);
    this.assistant = new NaukriApplicationAssistant(submissionRouter, applicationRepo, portalConnectionRepo);
    this.verifier = new NaukriStatusVerifier(applicationRepo);
  }

  public getCapabilities(): PortalCapability[] {
    return [...NAUKRI_CAPABILITIES];
  }

  public async getConnectionStatus(userId: UUID): Promise<PortalAgentStatusReport> {
    const [saved, ext] = await Promise.all([
      this.portalConnectionRepo?.getPortalConnection(userId, 'naukri') ?? Promise.resolve(null),
      this.extensionRepo.getConnection(userId),
    ]);

    const extConnected = Boolean(ext && ext.connectionState !== 'Disconnected');
    const status = saved?.connectionStatus ?? (extConnected ? 'needs_attention' : 'disconnected');

    return {
      portal: 'naukri',
      capabilities: this.getCapabilities(),
      connectionStatus: status,
      lastSuccessfulSync: saved?.lastSuccessfulSync ?? null,
      currentOperation:
        saved?.currentOperation ??
        (status === 'connected'
          ? 'Monitoring permitted Naukri job pages'
          : 'Open Naukri.com while signed in with the Sambo extension connected'),
      policyRestrictions: [
        'Respect Naukri Terms of Service; stop on CAPTCHA or unsupported redirects.',
        'External company-site redirects fall back to Manual Handoff unless ATS API credentials exist.',
      ],
      errorDetails: saved?.errorDetails ?? null,
      manualInterventionRequired: saved?.manualInterventionRequired ?? status !== 'connected',
    };
  }

  public async markSessionStatus(
    userId: UUID,
    connectionStatus: PortalAgentStatusReport['connectionStatus'],
    operation?: string,
    errorDetails?: string | null,
  ): Promise<PortalAgentStatusReport> {
    const report: PortalAgentStatusReport = {
      portal: 'naukri',
      capabilities: this.getCapabilities(),
      connectionStatus,
      lastSuccessfulSync: connectionStatus === 'connected' ? new Date().toISOString() : null,
      currentOperation: operation ?? (connectionStatus === 'connected' ? 'Naukri session active' : 'Idle'),
      policyRestrictions: [
        'Respect Naukri Terms of Service; stop on CAPTCHA or unsupported redirects.',
      ],
      errorDetails: errorDetails ?? null,
      manualInterventionRequired: connectionStatus !== 'connected',
    };

    if (this.portalConnectionRepo) {
      return this.portalConnectionRepo.upsertPortalConnection(userId, report);
    }
    return report;
  }

  public async discoverJobs(input: {
    userId: UUID;
    rawJobs: Array<Omit<DiscoveredJob, 'id' | 'userId' | 'discoveredAt' | 'platform'>>;
  }): Promise<DiscoveredJob[]> {
    const saved = await this.discovery.discoverAndRecord(input.userId, input.rawJobs);
    await this.markSessionStatus(input.userId, 'connected', `Discovered ${saved.length} Naukri job(s)`);
    return saved;
  }

  public async extractJob(input: {
    url: string;
    rawTitle?: string;
    rawCompany?: string;
    rawDescription?: string;
    rawLocation?: string | null;
    rawSalary?: string | null;
    rawExperience?: string | null;
    applyButtonText?: string | null;
    redirectTargetUrl?: string | null;
  }) {
    return this.extractor.extract(input);
  }

  public async prepareApplication(input: {
    userId: UUID;
    job: DiscoveredJob;
    match?: JobMatchResult | null;
    recipientEmail?: string | null;
  }): Promise<PreparedApplication> {
    const { answers } = await this.questionnaire.prepareResponses(input.userId, input.job);
    return this.prepService.prepareApplication({
      userId: input.userId,
      job: input.job,
      match: input.match,
      recipientEmail: input.recipientEmail,
      customQuestions: answers,
    });
  }

  public async getSubmissionRequirements(job: DiscoveredJob): Promise<{
    applicationType: DiscoveredJob['applicationType'];
    policyDecision: PolicyDecision;
    recommendedChannel: SubmissionMode;
    requiredUserAction: string;
  }> {
    const [portalStatus, ext] = await Promise.all([
      this.getConnectionStatus(job.userId),
      this.extensionRepo.getConnection(job.userId),
    ]);
    const policy = this.policyAdapter.evaluateJob(job, {
      portalStatus,
      extensionConnected: Boolean(ext && ext.connectionState !== 'Disconnected'),
    });

    const recommendedChannel: SubmissionMode =
      policy.decision === 'BROWSER_ASSISTED_ONLY' ? 'browser_assisted' : 'manual_handoff';

    return {
      applicationType: job.applicationType ?? 'browser_assisted',
      policyDecision: policy.decision,
      recommendedChannel,
      requiredUserAction:
        policy.decision === 'BROWSER_ASSISTED_ONLY'
          ? 'Approve prepared draft & questionnaire in Approval Center, then complete final Submit in Naukri tab.'
          : policy.reasons.join(' '),
    };
  }

  public async executePermittedAction(input: {
    userId: UUID;
    preparedId: UUID;
    timezone: string;
    browserSubmissionConfirmed?: boolean;
  }): Promise<{ prepared: PreparedApplication; submitted: boolean; message: string }> {
    return this.assistant.execute(input);
  }

  public async stopSafely(
    userId: UUID,
    discoveredJobId: UUID | null,
    diag: NaukriPageDiagnostics,
  ): Promise<PortalAgentStatusReport> {
    const current = await this.getConnectionStatus(userId);
    return this.assistant.stopSafelyWithDiagnostic(userId, discoveredJobId, diag, current);
  }

  public async verifyApplication(
    userId: UUID,
    discoveredJobId: UUID,
  ): Promise<{ verifiedSubmitted: boolean; status: string; evidence?: string }> {
    return this.verifier.verify(userId, discoveredJobId);
  }
}
