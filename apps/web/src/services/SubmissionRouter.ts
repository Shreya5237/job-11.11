import type {
  IProfileRepository,
  IResumeRepository,
  ISubmissionRepository,
  PreparedApplication,
  ScreeningQuestionAnswer,
  UUID,
} from '@jobs1111/shared-types';
import { DailyLimitReachedError, DuplicateApplicationError } from '@jobs1111/shared-utils';
import type { ApplicationService } from './ApplicationService.js';
import type { DailyLimitService } from './DailyLimitService.js';
import type { NotificationService } from './NotificationService.js';
import type { ATSConnectorRegistry } from './ats/ATSConnectors.js';
import type { EmailApplicationService } from './EmailApplicationService.js';
import { SubmissionPolicyEngine } from './SubmissionPolicyEngine.js';
import { computeApprovalContentHash } from './approvalHash.js';

export interface RouteSubmissionOutcome {
  prepared: PreparedApplication;
  submitted: boolean;
  uncertain?: boolean;
  message: string;
}

export interface DraftUpdateInput {
  resumeId?: UUID | null;
  generatedCoverLetter?: string;
  screeningAnswers?: ScreeningQuestionAnswer[];
  recipientEmail?: string | null;
  emailSubject?: string | null;
}

/**
 * Modular Submission Router supporting:
 * - Mode A: Authorized ATS API (Greenhouse, Lever, Ashby)
 * - Mode B: Approved Email Application (Gmail draft -> approved send)
 * - Mode C: Browser-Assisted Application (LinkedIn & Naukri Chrome Extension handoff)
 *
 * Binds approvals to exact draft content hashes and coordinates atomic quota reservation/release/reconciliation.
 */
export class SubmissionRouter {
  constructor(
    private readonly submissionRepo: ISubmissionRepository,
    private readonly profileRepo: IProfileRepository,
    private readonly resumeRepo: IResumeRepository,
    private readonly applicationService: ApplicationService,
    private readonly notificationService: NotificationService,
    _policyEngine: SubmissionPolicyEngine,
    private readonly atsRegistry: ATSConnectorRegistry,
    private readonly emailService: EmailApplicationService,
    private readonly dailyLimitService?: DailyLimitService,
  ) {}

  public async approvePreparedApplication(userId: UUID, preparedId: UUID): Promise<PreparedApplication> {
    const list = await this.submissionRepo.listPreparedApplications(userId);
    const target = list.find((p) => p.id === preparedId);
    if (!target) throw new Error('Prepared application not found');

    // Never allow approving a BLOCKED application
    if (target.policyDecision === 'BLOCKED') {
      throw new Error('Cannot approve an application blocked by the SubmissionPolicyEngine.');
    }

    const contentHash = computeApprovalContentHash(target);
    const updated = await this.submissionRepo.updatePreparedApplication(userId, preparedId, {
      approvedAt: new Date().toISOString(),
      contentHash,
      pipelineStatus: target.policyDecision === 'MANUAL_HANDOFF_REQUIRED' ? 'MANUAL_HANDOFF' : 'READY_TO_SUBMIT',
    });

    await this.submissionRepo.recordSubmissionAudit({
      userId,
      preparedApplicationId: updated.id,
      discoveredJobId: updated.discoveredJobId,
      policyDecision: updated.policyDecision,
      submissionMethod: updated.submissionMethod,
      pipelineStatus: updated.pipelineStatus,
      actor: 'user',
      details: { action: 'approved', contentHash },
    });

    return updated;
  }

  /**
   * Edits an application draft. If material content (resume, recipient, email subject,
   * cover letter, screening answers) changes after approval, clears approvedAt and
   * reverts pipelineStatus to PENDING_APPROVAL so stale approvals cannot be reused.
   */
  public async updatePreparedDraft(
    userId: UUID,
    preparedId: UUID,
    patch: DraftUpdateInput,
  ): Promise<{ prepared: PreparedApplication; approvalInvalidated: boolean }> {
    const list = await this.submissionRepo.listPreparedApplications(userId);
    const target = list.find((p) => p.id === preparedId);
    if (!target) throw new Error('Prepared application not found');

    const nextCandidate: PreparedApplication = {
      ...target,
      resumeId: patch.resumeId !== undefined ? patch.resumeId : target.resumeId,
      generatedCoverLetter: patch.generatedCoverLetter ?? target.generatedCoverLetter,
      screeningAnswers: patch.screeningAnswers ?? target.screeningAnswers,
      recipientEmail: patch.recipientEmail !== undefined ? patch.recipientEmail : target.recipientEmail,
      emailSubject: patch.emailSubject !== undefined ? patch.emailSubject : target.emailSubject,
    };

    const newHash = computeApprovalContentHash(nextCandidate);
    const prevHash = target.contentHash ?? computeApprovalContentHash(target);
    const approvalInvalidated = Boolean(target.approvedAt) && newHash !== prevHash;

    const updated = await this.submissionRepo.updatePreparedApplication(userId, preparedId, {
      resumeId: nextCandidate.resumeId,
      generatedCoverLetter: nextCandidate.generatedCoverLetter,
      screeningAnswers: nextCandidate.screeningAnswers,
      recipientEmail: nextCandidate.recipientEmail,
      emailSubject: nextCandidate.emailSubject,
      contentHash: newHash,
      ...(approvalInvalidated
        ? {
            approvedAt: null,
            pipelineStatus: target.policyDecision === 'BLOCKED' ? 'BLOCKED' : 'PENDING_APPROVAL',
          }
        : {}),
    });

    if (approvalInvalidated) {
      await this.submissionRepo.recordSubmissionAudit({
        userId,
        preparedApplicationId: updated.id,
        discoveredJobId: updated.discoveredJobId,
        policyDecision: updated.policyDecision,
        submissionMethod: updated.submissionMethod,
        pipelineStatus: updated.pipelineStatus,
        actor: 'system',
        details: { action: 'approval_invalidated_on_edit', prevHash, newHash },
      });
    }

    return { prepared: updated, approvalInvalidated };
  }

  public async rejectPreparedApplication(userId: UUID, preparedId: UUID, reason?: string): Promise<PreparedApplication> {
    const list = await this.submissionRepo.listPreparedApplications(userId);
    const target = list.find((p) => p.id === preparedId);
    if (!target) throw new Error('Prepared application not found');

    const updated = await this.submissionRepo.updatePreparedApplication(userId, preparedId, {
      pipelineStatus: 'REJECTED',
      approvedAt: null,
      failureReason: reason ?? 'Rejected by user in Approval Center',
    });

    await this.submissionRepo.recordSubmissionAudit({
      userId,
      preparedApplicationId: updated.id,
      discoveredJobId: updated.discoveredJobId,
      policyDecision: updated.policyDecision,
      submissionMethod: updated.submissionMethod,
      pipelineStatus: 'REJECTED',
      actor: 'user',
      details: { action: 'rejected', reason },
    });

    return updated;
  }

  public async dispatchSubmission(
    userId: UUID,
    preparedId: UUID,
    timezone: string,
    options?: { browserSubmissionConfirmed?: boolean },
  ): Promise<RouteSubmissionOutcome> {
    const list = await this.submissionRepo.listPreparedApplications(userId);
    const target = list.find((p) => p.id === preparedId);
    if (!target) throw new Error('Prepared application not found');

    // Enforce policy invariant (BLOCKED can never be overridden)
    if (target.policyDecision === 'BLOCKED') {
      await this.submissionRepo.recordSubmissionAudit({
        userId,
        preparedApplicationId: target.id,
        discoveredJobId: target.discoveredJobId,
        policyDecision: 'BLOCKED',
        submissionMethod: target.submissionMethod,
        pipelineStatus: 'BLOCKED',
        actor: 'policy_engine',
        details: { action: 'blocked_dispatch_attempt' },
      });
      return {
        prepared: target,
        submitted: false,
        message: 'Submission is BLOCKED by policy engine.',
      };
    }

    if (target.pipelineStatus === 'DUPLICATE') {
      return {
        prepared: target,
        submitted: false,
        message: 'Duplicate application prevented — already submitted.',
      };
    }

    if (target.pipelineStatus === 'REJECTED') {
      return {
        prepared: target,
        submitted: false,
        message: 'Application was rejected in the Approval Center.',
      };
    }

    if (!target.approvedAt) {
      return {
        prepared: target,
        submitted: false,
        message: 'Explicit approval in the Approval Center is required before submission.',
      };
    }

    // Verify content integrity since approval
    const liveHash = computeApprovalContentHash(target);
    if (target.contentHash && liveHash !== target.contentHash) {
      const invalidated = await this.submissionRepo.updatePreparedApplication(userId, target.id, {
        approvedAt: null,
        pipelineStatus: 'PENDING_APPROVAL',
        contentHash: liveHash,
      });
      await this.submissionRepo.recordSubmissionAudit({
        userId,
        preparedApplicationId: invalidated.id,
        discoveredJobId: invalidated.discoveredJobId,
        policyDecision: invalidated.policyDecision,
        submissionMethod: invalidated.submissionMethod,
        pipelineStatus: 'PENDING_APPROVAL',
        actor: 'system',
        details: { action: 'approval_invalidated_hash_mismatch', expected: target.contentHash, actual: liveHash },
      });
      return {
        prepared: invalidated,
        submitted: false,
        message: 'Draft content changed after approval. Re-approve in the Approval Center before submitting.',
      };
    }

    if (target.missingFields.length > 0) {
      return {
        prepared: target,
        submitted: false,
        message: `Missing required candidate fields: ${target.missingFields.join(', ')}.`,
      };
    }

    // Mode C without final confirmation stays READY_TO_SUBMIT (no quota consumed yet)
    if (target.submissionMethod === 'browser_assisted' && !options?.browserSubmissionConfirmed) {
      const handoff = await this.submissionRepo.updatePreparedApplication(userId, target.id, {
        pipelineStatus: 'READY_TO_SUBMIT',
      });
      await this.submissionRepo.recordSubmissionAudit({
        userId,
        preparedApplicationId: handoff.id,
        discoveredJobId: handoff.discoveredJobId,
        policyDecision: handoff.policyDecision,
        submissionMethod: 'browser_assisted',
        pipelineStatus: 'READY_TO_SUBMIT',
        actor: 'sambo',
        details: { action: 'awaiting_browser_user_submit' },
      });
      return {
        prepared: handoff,
        submitted: false,
        message:
          'Prepared for Chrome Extension browser-assisted submission. Complete final Submit on the portal and confirm completion.',
      };
    }

    if (target.submissionMethod === 'manual_handoff') {
      const manual = await this.submissionRepo.updatePreparedApplication(userId, target.id, {
        pipelineStatus: 'MANUAL_HANDOFF',
      });
      return {
        prepared: manual,
        submitted: false,
        message: 'Routed to manual handoff due to platform/authentication restrictions.',
      };
    }

    // Reserve combined daily quota slot atomically before transmitting
    if (this.dailyLimitService) {
      const reservation = await this.dailyLimitService.reserveSlot(userId, target.discoveredJobId, timezone);
      if (!reservation.reserved) {
        return {
          prepared: target,
          submitted: false,
          message: 'Daily application limit reached (max 20 verified applications per calendar day).',
        };
      }
    }

    await this.submissionRepo.updatePreparedApplication(userId, target.id, {
      pipelineStatus: 'SUBMITTING',
    });

    const [profile, allResumes, primaryResume] = await Promise.all([
      this.profileRepo.getProfile(userId),
      this.resumeRepo.listResumes(userId),
      this.resumeRepo.getPrimaryResume(userId),
    ]);
    const resume =
      (target.resumeId ? allResumes.find((r) => r.id === target.resumeId) : null) ?? primaryResume;

    // Mode A: Authorized ATS API
    if (target.submissionMethod === 'ats_api' && target.atsProvider && target.atsBoardToken && target.atsJobId) {
      const connector = this.atsRegistry.getConnector(target.atsProvider);
      try {
        const atsRes = await connector.submitApplication({
          boardToken: target.atsBoardToken,
          externalJobId: target.atsJobId,
          candidate: {
            fullName: profile?.fullName || '',
            email: profile?.email || '',
            phone: profile?.phone,
            resumeFileName: resume?.fileName || 'resume.pdf',
            resumeText: resume?.rawText,
          },
          coverLetter: target.generatedCoverLetter,
          answers: target.screeningAnswers.map((a) => ({ questionId: a.questionId, answer: a.answer })),
          idempotencyKey: target.idempotencyKey,
        });

        if (!atsRes.verifiedSubmitted) {
          await this.dailyLimitService?.releaseSlot(userId, target.discoveredJobId);
          return this.markFailed(userId, target, atsRes.failureReason || 'ATS submission did not verify');
        }

        return this.finalizeVerifiedSubmission(userId, target, resume?.id ?? null, timezone, {
          confirmationId: atsRes.confirmationId,
        });
      } catch (err) {
        // Uncertain network/timeout failure: hold slot as uncertain, NEVER blind retry
        await this.dailyLimitService?.markUncertain(userId, target.discoveredJobId);
        const msg = err instanceof Error ? err.message : 'Uncertain ATS submission outcome';
        const held = await this.submissionRepo.updatePreparedApplication(userId, target.id, {
          pipelineStatus: 'SUBMITTING',
          failureReason: `Submission status uncertain (${msg}). Reconcile before retrying.`,
        });
        await this.submissionRepo.recordSubmissionAudit({
          userId,
          preparedApplicationId: held.id,
          discoveredJobId: held.discoveredJobId,
          policyDecision: held.policyDecision,
          submissionMethod: held.submissionMethod,
          pipelineStatus: 'SUBMITTING',
          actor: 'submission_router',
          details: { action: 'uncertain_submission_result', error: msg },
        });
        return {
          prepared: held,
          submitted: false,
          uncertain: true,
          message: `Submission outcome uncertain (${msg}). Reconcile status before retrying.`,
        };
      }
    }

    // Mode B: Approved Email Application
    if (target.submissionMethod === 'email') {
      try {
        const emailRes = await this.emailService.sendApprovedEmail(userId, target, resume);
        if (!emailRes.sent) {
          await this.dailyLimitService?.releaseSlot(userId, target.discoveredJobId);
          await this.submissionRepo.updatePreparedApplication(userId, target.id, {
            emailDeliveryStatus: 'failed',
            failureReason: emailRes.error ?? 'Email send failed',
          });
          return this.markFailed(userId, target, emailRes.error || 'Email delivery failed');
        }

        await this.submissionRepo.updatePreparedApplication(userId, target.id, {
          emailDeliveryStatus: 'sent',
        });
        return this.finalizeVerifiedSubmission(userId, target, resume?.id ?? null, timezone, {
          emailMessageId: emailRes.messageId,
        });
      } catch (err) {
        await this.dailyLimitService?.markUncertain(userId, target.discoveredJobId);
        const msg = err instanceof Error ? err.message : 'Uncertain email send outcome';
        return {
          prepared: target,
          submitted: false,
          uncertain: true,
          message: `Email send outcome uncertain (${msg}). Check sent mail before retrying.`,
        };
      }
    }

    // Mode C: Verified Browser-Assisted Submission
    return this.finalizeVerifiedSubmission(userId, target, resume?.id ?? null, timezone, {
      browserConfirmed: true,
    });
  }

  /**
   * Resolves an uncertain submission without blind auto-retry.
   */
  public async reconcileUncertainSubmission(
    userId: UUID,
    preparedId: UUID,
    timezone: string,
    outcome: 'confirmed_submitted' | 'confirmed_not_submitted',
  ): Promise<RouteSubmissionOutcome> {
    const list = await this.submissionRepo.listPreparedApplications(userId);
    const target = list.find((p) => p.id === preparedId);
    if (!target) throw new Error('Prepared application not found');

    if (outcome === 'confirmed_submitted') {
      return this.finalizeVerifiedSubmission(userId, target, target.resumeId ?? null, timezone, {
        reconciledConfirmed: true,
      });
    }

    await this.dailyLimitService?.releaseSlot(userId, target.discoveredJobId);
    return this.markFailed(userId, target, 'Reconciled as not submitted; quota slot released.');
  }

  private async finalizeVerifiedSubmission(
    userId: UUID,
    target: PreparedApplication,
    resumeId: UUID | null,
    timezone: string,
    proof: Record<string, unknown>,
  ): Promise<RouteSubmissionOutcome> {
    try {
      await this.applicationService.submitConfirmedApplication({
        userId,
        discoveredJobId: target.discoveredJobId,
        resumeId,
        timezone,
      });

      const submitted = await this.submissionRepo.updatePreparedApplication(userId, target.id, {
        pipelineStatus: 'SUBMITTED',
        submittedAt: new Date().toISOString(),
        failureReason: null,
      });

      await this.submissionRepo.recordSubmissionAudit({
        userId,
        preparedApplicationId: submitted.id,
        discoveredJobId: submitted.discoveredJobId,
        policyDecision: submitted.policyDecision,
        submissionMethod: submitted.submissionMethod,
        pipelineStatus: 'SUBMITTED',
        actor: 'submission_router',
        details: proof,
      });

      return {
        prepared: submitted,
        submitted: true,
        message: `Application to ${target.company} verified and recorded.`,
      };
    } catch (err) {
      await this.dailyLimitService?.releaseSlot(userId, target.discoveredJobId);
      if (err instanceof DuplicateApplicationError) {
        const dup = await this.submissionRepo.updatePreparedApplication(userId, target.id, {
          pipelineStatus: 'DUPLICATE',
          failureReason: err.message,
        });
        return { prepared: dup, submitted: false, message: err.message };
      }
      if (err instanceof DailyLimitReachedError) {
        const limited = await this.submissionRepo.updatePreparedApplication(userId, target.id, {
          pipelineStatus: 'FAILED',
          failureReason: err.message,
        });
        return { prepared: limited, submitted: false, message: err.message };
      }
      const msg = err instanceof Error ? err.message : 'Submission recording failed';
      return this.markFailed(userId, target, msg);
    }
  }

  private async markFailed(
    userId: UUID,
    target: PreparedApplication,
    reason: string,
  ): Promise<RouteSubmissionOutcome> {
    const failed = await this.submissionRepo.updatePreparedApplication(userId, target.id, {
      pipelineStatus: 'FAILED',
      failureReason: reason,
    });

    await this.submissionRepo.recordSubmissionAudit({
      userId,
      preparedApplicationId: failed.id,
      discoveredJobId: failed.discoveredJobId,
      policyDecision: failed.policyDecision,
      submissionMethod: failed.submissionMethod,
      pipelineStatus: 'FAILED',
      actor: 'submission_router',
      details: { failureReason: reason },
    });

    await this.notificationService.send({
      userId,
      type: 'application_failed',
      title: 'Application Submission Failed',
      message: `${target.jobTitle} at ${target.company}: ${reason}`,
      actionUrl: '/approvals',
    });

    return { prepared: failed, submitted: false, message: reason };
  }
}
