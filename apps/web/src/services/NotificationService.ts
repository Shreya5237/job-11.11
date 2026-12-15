import type {
  AppNotification,
  INotificationRepository,
  NotificationPreferences,
  NotificationProvider,
  NotificationType,
  UUID,
} from '@jobs1111/shared-types';

const PREF_KEY_BY_TYPE: Record<NotificationType, keyof Omit<NotificationPreferences, 'userId'>> = {
  high_match_job: 'highMatchJob',
  application_submitted: 'applicationSubmitted',
  application_failed: 'applicationFailed',
  daily_limit_reached: 'dailyLimitReached',
  linkedin_session_unavailable: 'linkedinSessionUnavailable',
  extension_disconnected: 'extensionDisconnected',
  approval_required: 'approvalRequired',
  verified_response: 'verifiedResponse',
  interview_scheduled: 'interviewScheduled',
  follow_up_reminder: 'followUpReminder',
  daily_summary: 'dailySummary',
};

export class NotificationService implements NotificationProvider {
  constructor(private readonly notificationRepo: INotificationRepository) {}

  public async list(userId: UUID): Promise<AppNotification[]> {
    return this.notificationRepo.listNotifications(userId);
  }

  public async markRead(userId: UUID, notificationId: UUID): Promise<void> {
    return this.notificationRepo.markAsRead(userId, notificationId);
  }

  public async markAllRead(userId: UUID): Promise<void> {
    return this.notificationRepo.markAllAsRead(userId);
  }

  public async getPreferences(userId: UUID): Promise<NotificationPreferences> {
    return this.notificationRepo.getPreferences(userId);
  }

  public async updatePreferences(
    userId: UUID,
    patch: Partial<NotificationPreferences>,
  ): Promise<NotificationPreferences> {
    return this.notificationRepo.updatePreferences(userId, patch);
  }

  public async send(input: Omit<AppNotification, 'id' | 'createdAt' | 'read'>): Promise<AppNotification> {
    const prefs = await this.notificationRepo.getPreferences(input.userId);
    const prefKey = PREF_KEY_BY_TYPE[input.type];
    if (prefKey && prefs[prefKey] === false) {
      return {
        ...input,
        id: 'suppressed-by-preference',
        read: true,
        createdAt: new Date().toISOString(),
      };
    }
    return this.notificationRepo.createNotification(input);
  }

  public async sendDailySummary(
    userId: UUID,
    summary: { discovered: number; matched: number; submitted: number; remaining: number },
  ): Promise<AppNotification> {
    return this.send({
      userId,
      type: 'daily_summary',
      title: 'Daily Job Search Summary',
      message: `Today: ${summary.discovered} discovered, ${summary.matched} matched, ${summary.submitted} submitted (${summary.remaining} remaining).`,
      actionUrl: '/dashboard',
    });
  }

  public async sendFollowUpReminder(
    userId: UUID,
    jobTitle: string,
    company: string,
    followUpDate: string,
  ): Promise<AppNotification> {
    return this.send({
      userId,
      type: 'follow_up_reminder',
      title: 'Follow-Up Reminder',
      message: `Follow up on your ${jobTitle} application at ${company} (scheduled ${new Date(followUpDate).toLocaleDateString()}).`,
      actionUrl: '/applications',
    });
  }
}
