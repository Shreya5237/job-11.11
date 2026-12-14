import {
  DAILY_APPLICATION_LIMIT,
  DEFAULT_MATCH_WEIGHTS,
  DEFAULT_TIMEZONE,
  type AgentMessage,
  type AgentSettings,
  type AppNotification,
  type ApplicationEvent,
  type ApplicationResponseRecord,
  type ApplicationStatus,
  type DailyApplicationUsage,
  type DashboardKpis,
  type DiscoveredJob,
  type EducationRecord,
  type ExtensionConnection,
  type IAgentRepository,
  type IApplicationRepository,
  type IDailyLimitRepository,
  type IExtensionRepository,
  type IJobRepository,
  type INotificationRepository,
  type IProfileRepository,
  type IResumeRepository,
  type JobApplication,
  type JobMatchResult,
  type NotificationPreferences,
  type ParsedResumeData,
  type ResumeRecord,
  type SubmitApplicationInput,
  type SubmitApplicationResult,
  type UserJobPreferences,
  type UserProfile,
  type UUID,
} from '@jobs1111/shared-types';
import { getLocalCalendarDate, getNextMidnightReset, resolveTimezone } from '@jobs1111/shared-utils';

interface LocalDatabaseState {
  profiles: Record<UUID, UserProfile>;
  education: Record<UUID, EducationRecord[]>;
  preferences: Record<UUID, UserJobPreferences>;
  resumes: Record<UUID, ResumeRecord[]>;
  discoveredJobs: Record<UUID, DiscoveredJob[]>;
  matchResults: Record<UUID, Record<UUID, JobMatchResult>>;
  applications: Record<UUID, JobApplication[]>;
  events: Record<UUID, ApplicationEvent[]>;
  responses: Record<UUID, ApplicationResponseRecord[]>;
  dailyUsage: Record<string, DailyApplicationUsage>; // key: `${userId}:${usageDate}`
  agentSettings: Record<UUID, AgentSettings>;
  agentMessages: Record<UUID, AgentMessage[]>;
  notifications: Record<UUID, AppNotification[]>;
  notificationPreferences: Record<UUID, NotificationPreferences>;
  extensionConnections: Record<UUID, ExtensionConnection>;
}

const DEFAULT_STATE: LocalDatabaseState = {
  profiles: {},
  education: {},
  preferences: {},
  resumes: {},
  discoveredJobs: {},
  matchResults: {},
  applications: {},
  events: {},
  responses: {},
  dailyUsage: {},
  agentSettings: {},
  agentMessages: {},
  notifications: {},
  notificationPreferences: {},
  extensionConnections: {},
};

const STORAGE_KEY = 'jobs1111_local_store_v1';

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export class LocalStoreContext {
  private state: LocalDatabaseState;
  private readonly nowProvider: () => Date;
  private readonly useBrowserStorage: boolean;
  private lockPromise: Promise<void> = Promise.resolve();

  constructor(options?: { nowProvider?: () => Date; persistToStorage?: boolean }) {
    this.nowProvider = options?.nowProvider ?? (() => new Date());
    this.useBrowserStorage =
      (options?.persistToStorage ?? true) &&
      typeof window !== 'undefined' &&
      typeof window.localStorage !== 'undefined';

    this.state = this.loadState();
  }

  public now(): Date {
    return this.nowProvider();
  }

  public getState(): LocalDatabaseState {
    return this.state;
  }

  public save(): void {
    if (!this.useBrowserStorage) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage quota errors in sandbox
    }
  }

  public clearAll(): void {
    this.state = structuredClone(DEFAULT_STATE);
    if (this.useBrowserStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }

  /**
   * Simulates PostgreSQL pg_advisory_xact_lock serialization for atomic limit enforcement.
   */
  public async withTransactionLock<T>(fn: () => Promise<T> | T): Promise<T> {
    const previous = this.lockPromise;
    let release!: () => void;
    this.lockPromise = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  private loadState(): LocalDatabaseState {
    if (!this.useBrowserStorage) return structuredClone(DEFAULT_STATE);
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      return { ...structuredClone(DEFAULT_STATE), ...JSON.parse(raw) };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }
}

export class LocalProfileRepository implements IProfileRepository {
  constructor(private readonly ctx: LocalStoreContext) {}

  public async getProfile(userId: UUID): Promise<UserProfile | null> {
    return this.ctx.getState().profiles[userId] ?? null;
  }

  public async upsertProfile(profile: Partial<UserProfile> & { userId: UUID }): Promise<UserProfile> {
    const nowIso = this.ctx.now().toISOString();
    const existing = this.ctx.getState().profiles[profile.userId];
    const next: UserProfile = {
      id: existing?.id ?? createId(),
      userId: profile.userId,
      fullName: profile.fullName ?? existing?.fullName ?? '',
      email: profile.email ?? existing?.email ?? '',
      phone: profile.phone !== undefined ? profile.phone : existing?.phone ?? null,
      headline: profile.headline !== undefined ? profile.headline : existing?.headline ?? null,
      timezone: profile.timezone ?? existing?.timezone ?? DEFAULT_TIMEZONE,
      onboardingStep: profile.onboardingStep ?? existing?.onboardingStep ?? 1,
      onboardingCompleted: profile.onboardingCompleted ?? existing?.onboardingCompleted ?? false,
      samboActivated: profile.samboActivated ?? existing?.samboActivated ?? false,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    this.ctx.getState().profiles[profile.userId] = next;
    this.ctx.save();
    return next;
  }

  public async getEducation(userId: UUID): Promise<EducationRecord[]> {
    return this.ctx.getState().education[userId] ?? [];
  }

  public async saveEducation(
    userId: UUID,
    record: Omit<EducationRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
  ): Promise<EducationRecord> {
    const nowIso = this.ctx.now().toISOString();
    const item: EducationRecord = {
      ...record,
      id: createId(),
      userId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const list = this.ctx.getState().education[userId] ?? [];
    this.ctx.getState().education[userId] = [item, ...list];
    this.ctx.save();
    return item;
  }

  public async getPreferences(userId: UUID): Promise<UserJobPreferences | null> {
    return this.ctx.getState().preferences[userId] ?? null;
  }

  public async upsertPreferences(
    userId: UUID,
    prefs: Partial<UserJobPreferences>,
  ): Promise<UserJobPreferences> {
    const existing = this.ctx.getState().preferences[userId];
    const next: UserJobPreferences = {
      id: existing?.id ?? createId(),
      userId,
      roles: prefs.roles ?? existing?.roles ?? [],
      customRoles: prefs.customRoles ?? existing?.customRoles ?? [],
      employmentTypes: prefs.employmentTypes ?? existing?.employmentTypes ?? [],
      experienceLevel: prefs.experienceLevel ?? existing?.experienceLevel ?? 'Fresher',
      locations: prefs.locations ?? existing?.locations ?? [],
      workPreferences: prefs.workPreferences ?? existing?.workPreferences ?? [],
      fullTimeSalaryRange:
        prefs.fullTimeSalaryRange !== undefined
          ? prefs.fullTimeSalaryRange
          : existing?.fullTimeSalaryRange ?? null,
      internshipStipendRange:
        prefs.internshipStipendRange !== undefined
          ? prefs.internshipStipendRange
          : existing?.internshipStipendRange ?? null,
      customSalaryExpectation:
        prefs.customSalaryExpectation !== undefined
          ? prefs.customSalaryExpectation
          : existing?.customSalaryExpectation ?? null,
      preferredIndustries: prefs.preferredIndustries ?? existing?.preferredIndustries ?? [],
      preferredCompanySizes: prefs.preferredCompanySizes ?? existing?.preferredCompanySizes ?? [],
      requiredTechnologies: prefs.requiredTechnologies ?? existing?.requiredTechnologies ?? [],
      technologiesToLearn: prefs.technologiesToLearn ?? existing?.technologiesToLearn ?? [],
      excludedCompanies: prefs.excludedCompanies ?? existing?.excludedCompanies ?? [],
      excludedJobTypes: prefs.excludedJobTypes ?? existing?.excludedJobTypes ?? [],
      otherPreferences:
        prefs.otherPreferences !== undefined ? prefs.otherPreferences : existing?.otherPreferences ?? null,
      minimumMatchScore: prefs.minimumMatchScore ?? existing?.minimumMatchScore ?? 65,
      updatedAt: this.ctx.now().toISOString(),
    };
    this.ctx.getState().preferences[userId] = next;
    this.ctx.save();
    return next;
  }
}

export class LocalResumeRepository implements IResumeRepository {
  constructor(private readonly ctx: LocalStoreContext) {}

  public async listResumes(userId: UUID): Promise<ResumeRecord[]> {
    return this.ctx.getState().resumes[userId] ?? [];
  }

  public async getPrimaryResume(userId: UUID): Promise<ResumeRecord | null> {
    const list = await this.listResumes(userId);
    return list.find((r) => r.isPrimary) ?? list[0] ?? null;
  }

  public async saveResume(input: Omit<ResumeRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<ResumeRecord> {
    const nowIso = this.ctx.now().toISOString();
    const list = this.ctx.getState().resumes[input.userId] ?? [];
    if (input.isPrimary) {
      for (const r of list) r.isPrimary = false;
    }
    const created: ResumeRecord = {
      ...input,
      id: createId(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.ctx.getState().resumes[input.userId] = [created, ...list];
    this.ctx.save();
    return created;
  }

  public async updateParsedData(userId: UUID, resumeId: UUID, parsedData: ParsedResumeData): Promise<ResumeRecord> {
    const list = this.ctx.getState().resumes[userId] ?? [];
    const target = list.find((r) => r.id === resumeId);
    if (!target) throw new Error('Resume not found');
    target.parsedData = parsedData;
    target.updatedAt = this.ctx.now().toISOString();
    this.ctx.save();
    return target;
  }

  public async deleteResume(userId: UUID, resumeId: UUID): Promise<void> {
    const list = this.ctx.getState().resumes[userId] ?? [];
    this.ctx.getState().resumes[userId] = list.filter((r) => r.id !== resumeId);
    this.ctx.save();
  }
}

export class LocalJobRepository implements IJobRepository {
  constructor(private readonly ctx: LocalStoreContext) {}

  public async listDiscoveredJobs(userId: UUID): Promise<Array<DiscoveredJob & { match?: JobMatchResult | null }>> {
    const jobs = this.ctx.getState().discoveredJobs[userId] ?? [];
    const matches = this.ctx.getState().matchResults[userId] ?? {};
    return jobs.map((j) => ({
      ...j,
      match: matches[j.id] ?? null,
    }));
  }

  public async upsertDiscoveredJob(job: Omit<DiscoveredJob, 'id' | 'discoveredAt'>): Promise<DiscoveredJob> {
    const list = this.ctx.getState().discoveredJobs[job.userId] ?? [];
    const existing = list.find(
      (j) => j.platform === job.platform && j.externalJobId === job.externalJobId,
    );
    if (existing) {
      Object.assign(existing, job);
      this.ctx.save();
      return existing;
    }
    const created: DiscoveredJob = {
      ...job,
      id: createId(),
      discoveredAt: this.ctx.now().toISOString(),
    };
    this.ctx.getState().discoveredJobs[job.userId] = [created, ...list];
    this.ctx.save();
    return created;
  }

  public async saveMatchResult(result: Omit<JobMatchResult, 'id' | 'evaluatedAt'>): Promise<JobMatchResult> {
    const map = (this.ctx.getState().matchResults[result.userId] ??= {});
    const saved: JobMatchResult = {
      ...result,
      id: map[result.discoveredJobId]?.id ?? createId(),
      evaluatedAt: this.ctx.now().toISOString(),
    };
    map[result.discoveredJobId] = saved;
    this.ctx.save();
    return saved;
  }
}

export class LocalApplicationRepository implements IApplicationRepository, IDailyLimitRepository {
  constructor(private readonly ctx: LocalStoreContext) {}

  public async listApplications(userId: UUID): Promise<JobApplication[]> {
    return this.ctx.getState().applications[userId] ?? [];
  }

  public async listEvents(userId: UUID, limit = 50): Promise<ApplicationEvent[]> {
    return (this.ctx.getState().events[userId] ?? []).slice(0, limit);
  }

  public async getDailyUsage(userId: UUID, timezone: string): Promise<DailyApplicationUsage> {
    const tz = resolveTimezone(timezone || this.ctx.getState().profiles[userId]?.timezone);
    const now = this.ctx.now();
    const usageDate = getLocalCalendarDate(now, tz);
    const key = `${userId}:${usageDate}`;
    const configured = this.ctx.getState().agentSettings[userId]?.dailyLimit ?? DAILY_APPLICATION_LIMIT;
    const effectiveLimit = Math.min(configured, DAILY_APPLICATION_LIMIT);
    const existing = this.ctx.getState().dailyUsage[key];
    return {
      id: existing?.id ?? key,
      userId,
      usageDate,
      timezone: tz,
      submittedCount: existing?.submittedCount ?? 0,
      dailyLimit: effectiveLimit,
      nextResetAt: getNextMidnightReset(now, tz),
    };
  }

  public async submitApplicationAtomic(input: SubmitApplicationInput): Promise<SubmitApplicationResult> {
    return this.ctx.withTransactionLock(async () => {
      const tz = resolveTimezone(input.timezone || this.ctx.getState().profiles[input.userId]?.timezone);
      const now = this.ctx.now();
      const nowIso = now.toISOString();
      const usageDate = getLocalCalendarDate(now, tz);
      const key = `${input.userId}:${usageDate}`;
      const configured = this.ctx.getState().agentSettings[input.userId]?.dailyLimit ?? DAILY_APPLICATION_LIMIT;
      const effectiveLimit = Math.min(configured, DAILY_APPLICATION_LIMIT);

      const usage = (this.ctx.getState().dailyUsage[key] ??= {
        id: createId(),
        userId: input.userId,
        usageDate,
        timezone: tz,
        submittedCount: 0,
        dailyLimit: effectiveLimit,
        nextResetAt: getNextMidnightReset(now, tz),
      });
      usage.dailyLimit = effectiveLimit;
      usage.timezone = tz;
      usage.nextResetAt = getNextMidnightReset(now, tz);

      if (usage.submittedCount >= effectiveLimit) {
        return { accepted: false, reason: 'daily_limit_reached', usage: { ...usage } };
      }

      const jobs = this.ctx.getState().discoveredJobs[input.userId] ?? [];
      const job = jobs.find((j) => j.id === input.discoveredJobId);
      if (!job) {
        return { accepted: false, reason: 'validation_error', usage: { ...usage } };
      }

      const apps = (this.ctx.getState().applications[input.userId] ??= []);
      const duplicate = apps.find(
        (a) =>
          (a.discoveredJobId === job.id || a.externalJobId === job.externalJobId) &&
          a.status !== 'Failed' &&
          a.status !== 'Withdrawn',
      );
      if (duplicate) {
        return { accepted: false, reason: 'duplicate_application', usage: { ...usage } };
      }

      const match = this.ctx.getState().matchResults[input.userId]?.[job.id];
      const app: JobApplication = {
        id: createId(),
        userId: input.userId,
        discoveredJobId: job.id,
        resumeId: input.resumeId ?? null,
        externalJobId: job.externalJobId,
        jobTitle: job.title,
        company: job.company,
        location: job.location ?? null,
        employmentType: job.employmentType ?? null,
        matchScore: match?.matchScore ?? null,
        status: 'Applied',
        linkedinUrl: job.jobUrl,
        appliedAt: nowIso,
        failureReason: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      apps.unshift(app);
      usage.submittedCount += 1;

      const events = (this.ctx.getState().events[input.userId] ??= []);
      events.unshift({
        id: createId(),
        userId: input.userId,
        applicationId: app.id,
        discoveredJobId: job.id,
        eventType: 'application_submitted',
        title: `Application submitted to ${job.company}`,
        description: `${job.title} (${job.location ?? 'Unspecified'})`,
        createdAt: nowIso,
      });

      const notifs = (this.ctx.getState().notifications[input.userId] ??= []);
      notifs.unshift({
        id: createId(),
        userId: input.userId,
        type: 'application_submitted',
        title: 'Application Submitted',
        message: `Applied to ${job.title} at ${job.company}.`,
        read: false,
        actionUrl: '/applications',
        createdAt: nowIso,
      });

      if (usage.submittedCount >= effectiveLimit) {
        notifs.unshift({
          id: createId(),
          userId: input.userId,
          type: 'daily_limit_reached',
          title: 'Daily Application Limit Reached',
          message: `You have reached today's maximum of ${effectiveLimit} applications. Submissions resume at midnight.`,
          read: false,
          actionUrl: '/dashboard',
          createdAt: nowIso,
        });
      }

      this.ctx.save();
      return {
        accepted: true,
        application: app,
        usage: { ...usage },
      };
    });
  }

  public async updateApplicationStatus(
    userId: UUID,
    applicationId: UUID,
    status: ApplicationStatus,
    note?: string,
  ): Promise<JobApplication> {
    const apps = this.ctx.getState().applications[userId] ?? [];
    const target = apps.find((a) => a.id === applicationId);
    if (!target) throw new Error('Application not found');
    target.status = status;
    target.updatedAt = this.ctx.now().toISOString();

    await this.recordEvent({
      userId,
      applicationId,
      eventType: 'status_updated',
      title: `Status updated to ${status}`,
      description: note ?? null,
    });

    this.ctx.save();
    return target;
  }

  public async recordEvent(event: Omit<ApplicationEvent, 'id' | 'createdAt'>): Promise<ApplicationEvent> {
    const events = (this.ctx.getState().events[event.userId] ??= []);
    const created: ApplicationEvent = {
      ...event,
      id: createId(),
      createdAt: this.ctx.now().toISOString(),
    };
    events.unshift(created);
    this.ctx.save();
    return created;
  }

  public async listResponses(userId: UUID): Promise<ApplicationResponseRecord[]> {
    return this.ctx.getState().responses[userId] ?? [];
  }

  public async addResponse(
    response: Omit<ApplicationResponseRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<ApplicationResponseRecord> {
    const nowIso = this.ctx.now().toISOString();
    const list = (this.ctx.getState().responses[response.userId] ??= []);
    const created: ApplicationResponseRecord = {
      ...response,
      id: createId(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    list.unshift(created);
    this.ctx.save();
    return created;
  }

  public async getDashboardKpis(userId: UUID, timezone: string): Promise<DashboardKpis> {
    const jobs = this.ctx.getState().discoveredJobs[userId] ?? [];
    const matches = Object.values(this.ctx.getState().matchResults[userId] ?? {});
    const apps = this.ctx.getState().applications[userId] ?? [];
    const responses = this.ctx.getState().responses[userId] ?? [];
    const usage = await this.getDailyUsage(userId, timezone);

    const submitted = apps.filter(
      (a) => !['Discovered', 'Evaluated', 'Awaiting Approval', 'Failed'].includes(a.status),
    ).length;

    return {
      totalJobsDiscovered: jobs.length,
      jobsMatched: matches.filter((m) => m.matchScore >= 60).length,
      applicationsSubmitted: submitted,
      applicationsRemaining: Math.max(0, usage.dailyLimit - usage.submittedCount),
      responsesReceived: responses.length,
      interviewsScheduled: apps.filter((a) => a.status === 'Interview').length,
    };
  }
}

export class LocalAgentRepository implements IAgentRepository {
  constructor(private readonly ctx: LocalStoreContext) {}

  public async getSettings(userId: UUID): Promise<AgentSettings> {
    const existing = this.ctx.getState().agentSettings[userId];
    if (existing) return existing;
    const created: AgentSettings = {
      id: createId(),
      userId,
      status: 'inactive',
      dailyLimit: DAILY_APPLICATION_LIMIT,
      requireApprovalBeforeSubmit: true,
      scoringWeights: { ...DEFAULT_MATCH_WEIGHTS },
      modelIdentifier: 'nvidia/nemotron-3.5-lightning-30b-instruct',
      updatedAt: this.ctx.now().toISOString(),
    };
    this.ctx.getState().agentSettings[userId] = created;
    this.ctx.save();
    return created;
  }

  public async updateSettings(userId: UUID, patch: Partial<AgentSettings>): Promise<AgentSettings> {
    const current = await this.getSettings(userId);
    const updated: AgentSettings = {
      ...current,
      ...patch,
      dailyLimit: Math.min(patch.dailyLimit ?? current.dailyLimit, DAILY_APPLICATION_LIMIT),
      updatedAt: this.ctx.now().toISOString(),
    };
    this.ctx.getState().agentSettings[userId] = updated;
    this.ctx.save();
    return updated;
  }

  public async listMessages(userId: UUID): Promise<AgentMessage[]> {
    return this.ctx.getState().agentMessages[userId] ?? [];
  }

  public async appendMessage(message: Omit<AgentMessage, 'id' | 'createdAt'>): Promise<AgentMessage> {
    const list = (this.ctx.getState().agentMessages[message.userId] ??= []);
    const created: AgentMessage = {
      ...message,
      id: createId(),
      createdAt: this.ctx.now().toISOString(),
    };
    list.push(created);
    this.ctx.save();
    return created;
  }
}

export class LocalNotificationRepository implements INotificationRepository {
  constructor(private readonly ctx: LocalStoreContext) {}

  public async listNotifications(userId: UUID): Promise<AppNotification[]> {
    return this.ctx.getState().notifications[userId] ?? [];
  }

  public async markAsRead(userId: UUID, notificationId: UUID): Promise<void> {
    const list = this.ctx.getState().notifications[userId] ?? [];
    const target = list.find((n) => n.id === notificationId);
    if (target) target.read = true;
    this.ctx.save();
  }

  public async markAllAsRead(userId: UUID): Promise<void> {
    const list = this.ctx.getState().notifications[userId] ?? [];
    for (const n of list) n.read = true;
    this.ctx.save();
  }

  public async createNotification(
    input: Omit<AppNotification, 'id' | 'createdAt' | 'read'>,
  ): Promise<AppNotification> {
    const list = (this.ctx.getState().notifications[input.userId] ??= []);
    const created: AppNotification = {
      ...input,
      id: createId(),
      read: false,
      createdAt: this.ctx.now().toISOString(),
    };
    list.unshift(created);
    this.ctx.save();
    return created;
  }

  public async getPreferences(userId: UUID): Promise<NotificationPreferences> {
    const existing = this.ctx.getState().notificationPreferences[userId];
    if (existing) return existing;
    const defaults: NotificationPreferences = {
      userId,
      highMatchJob: true,
      applicationSubmitted: true,
      applicationFailed: true,
      dailyLimitReached: true,
      linkedinSessionUnavailable: true,
      extensionDisconnected: true,
      approvalRequired: true,
      verifiedResponse: true,
      interviewScheduled: true,
    };
    this.ctx.getState().notificationPreferences[userId] = defaults;
    this.ctx.save();
    return defaults;
  }

  public async updatePreferences(
    userId: UUID,
    patch: Partial<NotificationPreferences>,
  ): Promise<NotificationPreferences> {
    const current = await this.getPreferences(userId);
    const updated = { ...current, ...patch };
    this.ctx.getState().notificationPreferences[userId] = updated;
    this.ctx.save();
    return updated;
  }
}

export class LocalExtensionRepository implements IExtensionRepository {
  constructor(private readonly ctx: LocalStoreContext) {}

  public async getConnection(userId: UUID): Promise<ExtensionConnection | null> {
    return this.ctx.getState().extensionConnections[userId] ?? null;
  }

  public async upsertConnection(
    connection: Omit<ExtensionConnection, 'id' | 'updatedAt'>,
  ): Promise<ExtensionConnection> {
    const existing = this.ctx.getState().extensionConnections[connection.userId];
    const saved: ExtensionConnection = {
      ...connection,
      id: existing?.id ?? createId(),
      updatedAt: this.ctx.now().toISOString(),
    };
    this.ctx.getState().extensionConnections[connection.userId] = saved;
    this.ctx.save();
    return saved;
  }
}
