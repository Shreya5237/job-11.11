import type {
  IApplicationRepository,
  IPortalConnectionRepository,
  PortalAgentStatusReport,
  UUID,
} from '@jobs1111/shared-types';
import type { SubmissionRouter } from '../../services/SubmissionRouter.js';
import type { NaukriPageDiagnostics } from './types/naukriTypes.js';

export class NaukriApplicationAssistant {
  constructor(
    private readonly submissionRouter: SubmissionRouter,
    private readonly applicationRepo: IApplicationRepository,
    private readonly portalConnectionRepo?: IPortalConnectionRepository,
  ) {}

  public async execute(input: {
    userId: UUID;
    preparedId: UUID;
    timezone: string;
    browserSubmissionConfirmed?: boolean;
  }) {
    return this.submissionRouter.dispatchSubmission(input.userId, input.preparedId, input.timezone, {
      browserSubmissionConfirmed: input.browserSubmissionConfirmed,
    });
  }

  /**
   * Safe stop for unsupported pages, expired Naukri sessions, or CAPTCHA challenges.
   * Captures a diagnostic event and flags manual intervention without infinite retries.
   */
  public async stopSafelyWithDiagnostic(
    userId: UUID,
    discoveredJobId: UUID | null,
    diag: NaukriPageDiagnostics,
    currentStatus: PortalAgentStatusReport,
  ): Promise<PortalAgentStatusReport> {
    await this.applicationRepo.recordEvent({
      userId,
      discoveredJobId,
      eventType: 'awaiting_approval',
      title: 'Naukri Agent Paused for Manual Intervention',
      description: diag.reason,
      metadata: {
        diagnosticType: 'manual_intervention_required',
        url: diag.url,
        captchaDetected: diag.captchaDetected,
        sessionExpired: diag.sessionExpired,
        unsupportedRedirect: diag.unsupportedRedirect,
      },
    });

    const updated: PortalAgentStatusReport = {
      ...currentStatus,
      connectionStatus: diag.sessionExpired
        ? 'session_expired'
        : diag.captchaDetected || diag.unsupportedRedirect
          ? 'needs_attention'
          : currentStatus.connectionStatus,
      currentOperation: 'Paused cleanly for user review',
      errorDetails: diag.reason,
      manualInterventionRequired: true,
    };

    await this.portalConnectionRepo?.upsertPortalConnection(userId, updated);
    return updated;
  }
}
