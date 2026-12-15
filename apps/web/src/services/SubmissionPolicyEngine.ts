import { POLICY_VERSION, type PolicyDecision } from '@jobs1111/shared-types';
import { policyEvaluationInputSchema } from '@jobs1111/validation';

export interface PolicyEvaluationInput {
  platform: string;
  integrationType: 'ats_api' | 'email' | 'browser_extension' | 'external_portal';
  permissionStatus: 'granted' | 'missing' | 'denied';
  authenticationStatus: 'authenticated' | 'unauthenticated' | 'expired';
  submissionRestrictions?: string[];
  requireUserConfirmation?: boolean;
  captchaOrChallengeDetected?: boolean;
  atsProvider?: 'greenhouse' | 'lever' | 'ashby';
  hasAtsCredentials?: boolean;
  hasRecipientEmail?: boolean;
  hasOAuthEmailSession?: boolean;
  policyVersion?: string;
}

export interface PolicyEvaluationResult {
  decision: PolicyDecision;
  policyVersion: string;
  reasons: string[];
  canOverrideWithAI: false;
}

interface PortalPolicyConfig {
  version: string;
  allowsUnattendedSubmit: boolean;
  supportedBrowserAssisted: boolean;
}

const PORTAL_POLICY_REGISTRY: Record<string, PortalPolicyConfig> = {
  linkedin: {
    version: POLICY_VERSION,
    allowsUnattendedSubmit: false,
    supportedBrowserAssisted: true,
  },
  naukri: {
    version: POLICY_VERSION,
    allowsUnattendedSubmit: false,
    supportedBrowserAssisted: true,
  },
};

/**
 * Deterministic policy engine governing all application submissions.
 * Maintains versioned platform policies, defaults ambiguous/outdated rules
 * to MANUAL_HANDOFF_REQUIRED, and NEVER allows AI instructions to override BLOCKED.
 */
export class SubmissionPolicyEngine {
  public readonly currentPolicyVersion = POLICY_VERSION;

  public evaluate(rawInput: PolicyEvaluationInput): PolicyEvaluationResult {
    const input = policyEvaluationInputSchema.parse(rawInput);
    const reasons: string[] = [];

    // 1. Hard blocks: CAPTCHA/challenge, denied permission, or explicit platform prohibition
    if (input.captchaOrChallengeDetected) {
      reasons.push('CAPTCHA or anti-bot security challenge detected; automation is strictly blocked.');
      return { decision: 'BLOCKED', policyVersion: POLICY_VERSION, reasons, canOverrideWithAI: false };
    }

    if (input.permissionStatus === 'denied') {
      reasons.push('Submission permission is explicitly denied.');
      return { decision: 'BLOCKED', policyVersion: POLICY_VERSION, reasons, canOverrideWithAI: false };
    }

    if (
      input.submissionRestrictions.some((r) =>
        /prohibited|tos_violation|unattended_bot_disallowed/i.test(r),
      )
    ) {
      reasons.push('Platform submission restrictions forbid automated submission.');
      return { decision: 'BLOCKED', policyVersion: POLICY_VERSION, reasons, canOverrideWithAI: false };
    }

    // Ambiguous or outdated policy version falls back safely to manual handoff
    if (input.policyVersion && input.policyVersion !== POLICY_VERSION) {
      reasons.push(
        `Policy version mismatch (${input.policyVersion} != ${POLICY_VERSION}); defaulting to manual handoff.`,
      );
      return { decision: 'MANUAL_HANDOFF_REQUIRED', policyVersion: POLICY_VERSION, reasons, canOverrideWithAI: false };
    }

    // 2. Mode A: Authorized ATS API (Greenhouse, Lever, Ashby)
    if (input.integrationType === 'ats_api') {
      if (
        input.atsProvider &&
        input.permissionStatus === 'granted' &&
        input.authenticationStatus === 'authenticated' &&
        input.hasAtsCredentials
      ) {
        reasons.push(`Authorized ${input.atsProvider} ATS credentials and permission verified.`);
        return { decision: 'API_SUBMISSION_ALLOWED', policyVersion: POLICY_VERSION, reasons, canOverrideWithAI: false };
      }
      reasons.push('Public ATS board listing lacks submission credentials or authorization; falling back to manual handoff.');
      return { decision: 'MANUAL_HANDOFF_REQUIRED', policyVersion: POLICY_VERSION, reasons, canOverrideWithAI: false };
    }

    // 3. Mode B: Approved Email Application
    if (input.integrationType === 'email') {
      if (input.hasRecipientEmail) {
        if (!input.hasOAuthEmailSession || input.authenticationStatus !== 'authenticated') {
          reasons.push('Email draft prepared; connect Gmail OAuth or approve email dispatch before sending.');
        } else {
          reasons.push('Explicit user approval required before sending recruitment email via Gmail.');
        }
        return { decision: 'EMAIL_APPROVAL_REQUIRED', policyVersion: POLICY_VERSION, reasons, canOverrideWithAI: false };
      }
      reasons.push('No authorized recruiter or careers email address available.');
      return { decision: 'MANUAL_HANDOFF_REQUIRED', policyVersion: POLICY_VERSION, reasons, canOverrideWithAI: false };
    }

    // 4. Mode C: Browser-Assisted Application (LinkedIn & Naukri via Chrome Extension)
    if (input.integrationType === 'browser_extension') {
      const portalKey = input.platform.toLowerCase();
      const policyCfg = PORTAL_POLICY_REGISTRY[portalKey];
      if (!policyCfg || !policyCfg.supportedBrowserAssisted) {
        reasons.push(`No verified browser-assisted policy for ${input.platform}; defaulting to manual handoff.`);
        return { decision: 'MANUAL_HANDOFF_REQUIRED', policyVersion: POLICY_VERSION, reasons, canOverrideWithAI: false };
      }
      const portalLabel = portalKey === 'naukri' ? 'Naukri' : 'LinkedIn';
      if (input.authenticationStatus !== 'authenticated') {
        reasons.push(`User must sign into ${portalLabel} in their Chrome browser session first.`);
        return { decision: 'MANUAL_HANDOFF_REQUIRED', policyVersion: POLICY_VERSION, reasons, canOverrideWithAI: false };
      }
      if (input.permissionStatus !== 'granted') {
        reasons.push('Extension authorization is missing or disconnected.');
        return { decision: 'MANUAL_HANDOFF_REQUIRED', policyVersion: POLICY_VERSION, reasons, canOverrideWithAI: false };
      }
      reasons.push(
        input.requireUserConfirmation
          ? `Permitted browser-assisted workflow on ${portalLabel}: Sambo prepares fields and requires user final review/submission.`
          : `${portalLabel} policy requires user-controlled browser session and final submission confirmation.`,
      );
      return { decision: 'BROWSER_ASSISTED_ONLY', policyVersion: POLICY_VERSION, reasons, canOverrideWithAI: false };
    }

    // 5. External Portal fallback
    reasons.push('External portal does not expose an authorized submission API; manual handoff required.');
    return { decision: 'MANUAL_HANDOFF_REQUIRED', policyVersion: POLICY_VERSION, reasons, canOverrideWithAI: false };
  }

  public assertNotBlocked(result: PolicyEvaluationResult): void {
    if (result.decision === 'BLOCKED') {
      throw new Error(result.reasons.join(' ') || 'Submission is BLOCKED by policy engine.');
    }
  }
}
