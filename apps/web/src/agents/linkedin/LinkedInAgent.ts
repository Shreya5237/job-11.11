import type {
  DiscoveredJob,
  IApplicationRepository,
  IExtensionRepository,
  IPortalConnectionRepository,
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
import { PlatformProviderRegistry } from '@jobs1111/shared-utils';
import type { ApplicationPrepService } from '../../services/ApplicationPrepService.js';
import type { JobDiscoveryService } from '../../services/JobDiscoveryService.js';
import type { LinkedInIntegrationService } from '../../services/LinkedInIntegrationService.js';
import type { SubmissionPolicyEngine } from '../../services/SubmissionPolicyEngine.js';
import type { SubmissionRouter } from '../../services/SubmissionRouter.js';

const LINKEDIN_CAPABILITIES: PortalCapability[] = [
  'session_detection',
  'permitted_discovery',
  'job_extraction',
  'native_form_prepare',
  'external_ats_detection',
  'questionnaire_prepare',
  'status_verification',
];

/**
 * LinkedIn implementation of PortalAgent wrapping existing LinkedIn services
 * (preserving 100% of existing behavior without duplication).
 */
export class LinkedInAgent implements PortalAgent {
  public readonly portal: JobPlatform = 'linkedin';

  constructor(
    private readonly discoveryService: JobDiscoveryService,
    private readonly prepService: ApplicationPrepService,
    private readonly submissionRouter: SubmissionRouter,
    _linkedInService: LinkedInIntegrationService,
    private readonly extensionRepo: IExtensionRepository,
    private readonly applicationRepo: IApplicationRepository,
    private readonly policyEngine: SubmissionPolicyEngine,
    private readonly portalConnectionRepo?: IPortalConnectionRepository,
  ) {}

  public getCapabilities(): PortalCapability[] {
    return [...LINKEDIN_CAPABILITIES];
  }

  public async getConnectionStatus(userId: UUID): Promise<PortalAgentStatusReport> {
    const [ext, saved] = await Promise.all([
      this.extensionRepo.getConnection(userId),
      this.portalConnectionRepo?.getPortalConnection(userId, 'linkedin') ?? Promise.resolve(null),
    ]);

    const connected = Boolean(ext && ext.connectionState !== 'Disconnected' && ext.linkedinSessionDetected);
    const status: PortalAgentStatusReport['connectionStatus'] = connected
      ? 'connected'
      : ext && !ext.linkedinSessionDetected
        ? 'session_expired'
        : saved?.connectionStatus ?? 'disconnected';

    return {
      portal: 'linkedin',
      capabilities: this.getCapabilities(),
      connectionStatus: status,
      lastSuccessfulSync: ext?.lastSyncAt ?? saved?.lastSuccessfulSync ?? null,
      currentOperation: saved?.currentOperation ?? (connected ? 'Monitoring permitted LinkedIn job pages' : 'Waiting for Chrome extension & LinkedIn login'),
      policyRestrictions: [
        'No unattended submission where LinkedIn requires user confirmation.',
        'Stop immediately on CAPTCHA or security challenge.',
      ],
      errorDetails: saved?.errorDetails ?? null,
      manualInterventionRequired: !connected || Boolean(saved?.manualInterventionRequired),
    };
  }

  public async discoverJobs(input: {
    userId: UUID;
    rawJobs: Array<Omit<DiscoveredJob, 'id' | 'userId' | 'discoveredAt' | 'platform'>>;
  }): Promise<DiscoveredJob[]> {
    const results: DiscoveredJob[] = [];
    for (const raw of input.rawJobs) {
      const saved = await this.discoveryService.recordDiscoveredJob(input.userId, {
        ...raw,
        platform: 'linkedin',
      });
      results.push(saved);
    }

    await this.portalConnectionRepo?.upsertPortalConnection(input.userId, {
      ...(await this.getConnectionStatus(input.userId)),
      lastSuccessfulSync: new Date().toISOString(),
      currentOperation: `Discovered ${results.length} LinkedIn job(s)`,
    });

    return results;
  }

  public async extractJob(input: {
    url: string;
    rawTitle?: string;
    rawCompany?: string;
    rawDescription?: string;
    rawLocation?: string | null;
    rawSalary?: string | null;
    rawExperience?: string | null;
  }) {
    const provider = new PlatformProviderRegistry().getProvider('linkedin');
    const canonicalUrl = provider.normalizeJobUrl(input.url);
    const externalJobId = provider.extractExternalJobId(canonicalUrl) ?? `li-${Date.now()}`;
    const desc = input.rawDescription ?? '';
    const isExternalAts = /greenhouse\.io|lever\.co|ashbyhq\.com|workday|icims/i.test(canonicalUrl);

    return {
      externalJobId,
      canonicalUrl,
      title: input.rawTitle?.trim() || 'LinkedIn Software Role',
      company: input.rawCompany?.trim() || 'LinkedIn Employer',
      location: input.rawLocation ?? null,
      salaryText: input.rawSalary ?? null,
      experienceRequirements: input.rawExperience ?? null,
      applicationType: isExternalAts ? ('external_ats' as const) : ('browser_assisted' as const),
      description: desc,
    };
  }

  public async prepareApplication(input: {
    userId: UUID;
    job: DiscoveredJob;
    match?: JobMatchResult | null;
    recipientEmail?: string | null;
  }): Promise<PreparedApplication> {
    return this.prepService.prepareApplication({
      userId: input.userId,
      job: input.job,
      match: input.match,
      recipientEmail: input.recipientEmail,
    });
  }

  public async getSubmissionRequirements(job: DiscoveredJob): Promise<{
    applicationType: DiscoveredJob['applicationType'];
    policyDecision: PolicyDecision;
    recommendedChannel: SubmissionMode;
    requiredUserAction: string;
  }> {
    const ext = await this.extensionRepo.getConnection(job.userId);
    const extensionConnected = Boolean(ext && ext.connectionState !== 'Disconnected');
    const linkedinSessionAvailable = Boolean(ext?.linkedinSessionDetected);
    const policy = this.policyEngine.evaluate({
      platform: 'linkedin',
      integrationType: job.applicationType === 'external_ats' ? 'external_portal' : 'browser_extension',
      permissionStatus: extensionConnected ? 'granted' : 'missing',
      authenticationStatus: linkedinSessionAvailable ? 'authenticated' : 'unauthenticated',
      requireUserConfirmation: true,
    });

    const recommendedChannel: SubmissionMode =
      policy.decision === 'BROWSER_ASSISTED_ONLY' ? 'browser_assisted' : 'manual_handoff';

    return {
      applicationType: job.applicationType ?? 'browser_assisted',
      policyDecision: policy.decision,
      recommendedChannel,
      requiredUserAction:
        policy.decision === 'BROWSER_ASSISTED_ONLY'
          ? 'Review prepared answers in Approval Center and confirm final Submit in Chrome extension.'
          : policy.reasons.join(' '),
    };
  }

  public async executePermittedAction(input: {
    userId: UUID;
    preparedId: UUID;
    timezone: string;
    browserSubmissionConfirmed?: boolean;
  }): Promise<{ prepared: PreparedApplication; submitted: boolean; message: string }> {
    return this.submissionRouter.dispatchSubmission(input.userId, input.preparedId, input.timezone, {
      browserSubmissionConfirmed: input.browserSubmissionConfirmed,
    });
  }

  public async verifyApplication(
    userId: UUID,
    discoveredJobId: UUID,
  ): Promise<{ verifiedSubmitted: boolean; status: string; evidence?: string }> {
    const apps = await this.applicationRepo.listApplications(userId);
    const match = apps.find((a) => a.discoveredJobId === discoveredJobId);
    if (!match) {
      return { verifiedSubmitted: false, status: 'NOT_SUBMITTED' };
    }
    const confirmed = !['Discovered', 'Evaluated', 'Awaiting Approval', 'Failed', 'Withdrawn'].includes(
      match.status,
    );
    return {
      verifiedSubmitted: confirmed,
      status: match.status,
      evidence: match.appliedAt ? `Recorded application ${match.id} at ${match.appliedAt}` : undefined,
    };
  }
}
