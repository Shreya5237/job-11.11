import type { DiscoveredJob, PortalAgentStatusReport } from '@jobs1111/shared-types';
import type { PolicyEvaluationResult, SubmissionPolicyEngine } from '../../services/SubmissionPolicyEngine.js';

export interface NaukriPolicyContext {
  portalStatus: PortalAgentStatusReport | null;
  extensionConnected: boolean;
  captchaDetected?: boolean;
  unsupportedPage?: boolean;
  submissionRestrictions?: string[];
}

/**
 * Translates Naukri job + browser session state into deterministic PolicyEngine inputs.
 * Never bypasses CAPTCHA, login walls, or unsupported redirects.
 */
export class NaukriPolicyAdapter {
  constructor(private readonly policyEngine: SubmissionPolicyEngine) {}

  public evaluateJob(job: DiscoveredJob, ctx: NaukriPolicyContext): PolicyEvaluationResult {
    const restrictions = [...(ctx.submissionRestrictions ?? [])];

    if (ctx.unsupportedPage) {
      restrictions.push('unsupported_page_structure');
    }

    const isExternalAts = job.applicationType === 'external_ats' || job.applicationType === 'manual';
    const isConnected = ctx.portalStatus?.connectionStatus === 'connected' && ctx.extensionConnected;
    const isExpired = ctx.portalStatus?.connectionStatus === 'session_expired';

    return this.policyEngine.evaluate({
      platform: 'naukri',
      integrationType: isExternalAts ? 'external_portal' : 'browser_extension',
      permissionStatus: ctx.extensionConnected ? 'granted' : 'missing',
      authenticationStatus: isConnected ? 'authenticated' : isExpired ? 'expired' : 'unauthenticated',
      submissionRestrictions: restrictions,
      requireUserConfirmation: true,
      captchaOrChallengeDetected: Boolean(ctx.captchaDetected),
    });
  }
}
