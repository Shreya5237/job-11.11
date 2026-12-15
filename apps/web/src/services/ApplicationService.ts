import type {
  ApplicationEvent,
  ApplicationResponseRecord,
  ApplicationStatus,
  DashboardKpis,
  IApplicationRepository,
  JobApplication,
  SubmitApplicationResult,
  UUID,
} from '@jobs1111/shared-types';
import { applicationStatusUpdateSchema, manualResponseInputSchema } from '@jobs1111/validation';
import {
  DailyLimitReachedError,
  DuplicateApplicationError,
  ValidationError,
} from '@jobs1111/shared-utils';
import type { DailyLimitService } from './DailyLimitService.js';
import type { NotificationService } from './NotificationService.js';

export class ApplicationService {
  constructor(
    private readonly applicationRepo: IApplicationRepository,
    private readonly dailyLimitService: DailyLimitService,
    private readonly notificationService: NotificationService,
  ) {}

  public async listApplications(userId: UUID): Promise<JobApplication[]> {
    return this.applicationRepo.listApplications(userId);
  }

  public async listEvents(userId: UUID, limit = 50): Promise<ApplicationEvent[]> {
    return this.applicationRepo.listEvents(userId, limit);
  }

  public async getDashboardKpis(userId: UUID, timezone: string): Promise<DashboardKpis> {
    return this.applicationRepo.getDashboardKpis(userId, timezone);
  }

  public async submitConfirmedApplication(input: {
    userId: UUID;
    discoveredJobId: UUID;
    resumeId?: UUID | null;
    timezone: string;
  }): Promise<SubmitApplicationResult> {
    await this.dailyLimitService.assertCanSubmit(input.userId, input.timezone);

    const result = await this.applicationRepo.submitApplicationAtomic(input);
    if (!result.accepted) {
      if (result.reason === 'daily_limit_reached') {
        throw new DailyLimitReachedError(result.usage.dailyLimit, result.usage.nextResetAt);
      }
      if (result.reason === 'duplicate_application') {
        throw new DuplicateApplicationError(input.discoveredJobId);
      }
      throw new ValidationError('Could not record application submission.');
    }

    return result;
  }

  public async updateStatus(
    userId: UUID,
    applicationId: UUID,
    status: ApplicationStatus,
    note?: string,
  ): Promise<JobApplication> {
    const parsed = applicationStatusUpdateSchema.safeParse({ status, note });
    if (!parsed.success) {
      throw new ValidationError('Invalid application status update', parsed.error.flatten());
    }
    return this.applicationRepo.updateApplicationStatus(userId, applicationId, parsed.data.status, parsed.data.note);
  }

  public async updateDetails(
    userId: UUID,
    applicationId: UUID,
    patch: { notes?: string | null; followUpDate?: string | null },
  ): Promise<JobApplication> {
    if (!this.applicationRepo.updateApplicationDetails) {
      throw new Error('Application details update not supported');
    }
    return this.applicationRepo.updateApplicationDetails(userId, applicationId, patch);
  }

  public async listResponses(userId: UUID): Promise<ApplicationResponseRecord[]> {
    return this.applicationRepo.listResponses(userId);
  }

  public async addResponse(
    userId: UUID,
    input: Omit<ApplicationResponseRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
  ): Promise<ApplicationResponseRecord> {
    const parsed = manualResponseInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError('Invalid response payload', parsed.error.flatten());
    }

    const saved = await this.applicationRepo.addResponse({
      userId,
      ...parsed.data,
    });

    const mappedStatus: ApplicationStatus | null =
      parsed.data.responseType === 'Interview Invitation'
        ? 'Interview'
        : parsed.data.responseType === 'Assessment Invitation'
          ? 'Assessment'
          : parsed.data.responseType === 'Rejection'
            ? 'Rejected'
            : parsed.data.responseType === 'Recruiter Response'
              ? 'Response Received'
              : null;

    if (mappedStatus) {
      await this.applicationRepo.updateApplicationStatus(userId, parsed.data.applicationId, mappedStatus, parsed.data.notes ?? undefined);
    }

    if (parsed.data.responseType === 'Interview Invitation') {
      await this.notificationService.send({
        userId,
        type: 'interview_scheduled',
        title: 'Interview Recorded',
        message: 'An interview invitation has been recorded in your Responses tracker.',
        actionUrl: '/responses',
      });
    } else if (parsed.data.source === 'verified_linkedin') {
      await this.notificationService.send({
        userId,
        type: 'verified_response',
        title: 'Verified Application Update',
        message: `New verified ${parsed.data.responseType} received.`,
        actionUrl: '/responses',
      });
    }

    return saved;
  }
}
