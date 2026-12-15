import { describe, expect, it } from 'vitest';
import { SubmissionPolicyEngine } from '../../apps/web/src/services/SubmissionPolicyEngine.js';

describe('SubmissionPolicyEngine', () => {
  const engine = new SubmissionPolicyEngine();

  it('returns API_SUBMISSION_ALLOWED for authorized ATS with credentials and permission', () => {
    const res = engine.evaluate({
      platform: 'greenhouse',
      integrationType: 'ats_api',
      permissionStatus: 'granted',
      authenticationStatus: 'authenticated',
      atsProvider: 'greenhouse',
      hasAtsCredentials: true,
    });
    expect(res.decision).toBe('API_SUBMISSION_ALLOWED');
    expect(res.canOverrideWithAI).toBe(false);
  });

  it('returns MANUAL_HANDOFF_REQUIRED when public ATS listing lacks submission credentials', () => {
    const res = engine.evaluate({
      platform: 'lever',
      integrationType: 'ats_api',
      permissionStatus: 'missing',
      authenticationStatus: 'unauthenticated',
      atsProvider: 'lever',
      hasAtsCredentials: false,
    });
    expect(res.decision).toBe('MANUAL_HANDOFF_REQUIRED');
  });

  it('returns EMAIL_APPROVAL_REQUIRED for Mode B email applications', () => {
    const res = engine.evaluate({
      platform: 'linkedin',
      integrationType: 'email',
      permissionStatus: 'granted',
      authenticationStatus: 'authenticated',
      hasRecipientEmail: true,
      hasOAuthEmailSession: true,
    });
    expect(res.decision).toBe('EMAIL_APPROVAL_REQUIRED');
  });

  it('returns BROWSER_ASSISTED_ONLY for authenticated LinkedIn extension workflow', () => {
    const res = engine.evaluate({
      platform: 'linkedin',
      integrationType: 'browser_extension',
      permissionStatus: 'granted',
      authenticationStatus: 'authenticated',
      requireUserConfirmation: true,
    });
    expect(res.decision).toBe('BROWSER_ASSISTED_ONLY');
  });

  it('returns BLOCKED on CAPTCHA, denied permission, or prohibited action and refuses override', () => {
    const captchaBlocked = engine.evaluate({
      platform: 'linkedin',
      integrationType: 'browser_extension',
      permissionStatus: 'granted',
      authenticationStatus: 'authenticated',
      captchaOrChallengeDetected: true,
    });
    expect(captchaBlocked.decision).toBe('BLOCKED');
    expect(() => engine.assertNotBlocked(captchaBlocked)).toThrow(/blocked/i);

    const tosBlocked = engine.evaluate({
      platform: 'linkedin',
      integrationType: 'browser_extension',
      permissionStatus: 'granted',
      authenticationStatus: 'authenticated',
      submissionRestrictions: ['unattended_bot_disallowed'],
    });
    expect(tosBlocked.decision).toBe('BLOCKED');
  });
});
