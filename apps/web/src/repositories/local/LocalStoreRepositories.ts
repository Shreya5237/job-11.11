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
  type ATSIntegrationConfig,
  type AutomationRun,
  type AutomationSchedule,
  type CertificationRecord,
  type DailyApplicationUsage,
  type DashboardKpis,
  type DiscoveredJob,
  type EducationRecord,
  type EmailConnectionConfig,
  type ExtensionConnection,
  type IAgentRepository,
  type IApplicationRepository,
  type IDailyLimitRepository,
  type IExtensionRepository,
  type IJobRepository,
  type INotificationRepository,
  type IPortalConnectionRepository,
  type IProfileRepository,
  type IResumeRepository,
  type ISchedulerRepository,
  type ISubmissionRepository,
  type JobApplication,
  type JobMatchResult,
  type JobPlatform,
  type NotificationPreferences,
  type ParsedResumeData,
  type PortalAgentStatusReport,
  type PreparedApplication,
  type ProjectRecord,
  type QuotaReservation,
  type ResumeRecord,
  type SubmissionAuditRecord,
  type SubmitApplicationInput,
  type SubmitApplicationResult,
  type UserJobPreferences,
  type UserProfile,
  type UUID,
  type WorkExperienceRecord,
} from '@jobs1111/shared-types';
import { getLocalCalendarDate, getNextMidnightReset, resolveTimezone } from '@jobs1111/shared-utils';

interface LocalDatabaseState {
  profiles: Record<UUID, UserProfile>;
  education: Record<UUID, EducationRecord[]>;
  workExperience: Record<UUID, WorkExperienceRecord[]>;
  projects: Record<UUID, ProjectRecord[]>;
  certifications: Record<UUID, CertificationRecord[]>;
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
  automationSchedules: Record<UUID, AutomationSchedule>;
  automationRuns: Record<UUID, AutomationRun[]>;
  preparedApplications: Record<UUID, PreparedApplication[]>;
  atsIntegrations: Record<UUID, ATSIntegrationConfig[]>;
  emailConnections: Record<UUID, EmailConnectionConfig>;
  submissionAudits: Record<UUID, SubmissionAuditRecord[]>;
  portalConnections: Record<UUID, Record<string, PortalAgentStatusReport>>;
  quotaReservations: Record<UUID, QuotaReservation[]>;
}

const DEFAULT_STATE: LocalDatabaseState = {
  profiles: {},
  education: {},
  workExperience: {},
  projects: {},
  certifications: {},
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
  automationSchedules: {},
  automationRuns: {},
  preparedApplications: {},
  atsIntegrations: {},
  emailConnections: {},
  submissionAudits: {},
  portalConnections: {},
  quotaReservations: {},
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
      noticePeriodDays:
        profile.noticePeriodDays !== undefined
          ? profile.noticePeriodDays
          : existing?.noticePeriodDays ?? null,
      noticePeriodLabel:
        profile.noticePeriodLabel !== undefined
          ? profile.noticePeriodLabel
          : existing?.noticePeriodLabel ?? null,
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

  public async deleteEducation(userId: UUID, id: UUID): Promise<void> {
    this.ctx.getState().education[userId] = (this.ctx.getState().education[userId] ?? []).filter(
      (e) => e.id !== id,
    );
    this.ctx.save();
  }

  public async getWorkExperience(userId: UUID): Promise<WorkExperienceRecord[]> {
    return this.ctx.getState().workExperience[userId] ?? [];
  }

  public async saveWorkExperience(
    userId: UUID,
    record: Omit<WorkExperienceRecord, 'id' | 'userId'>,
  ): Promise<WorkExperienceRecord> {
    const item: WorkExperienceRecord = { ...record, id: createId(), userId };
    const list = this.ctx.getState().workExperience[userId] ?? [];
    this.ctx.getState().workExperience[userId] = [item, ...list];
    this.ctx.save();
    return item;
  }

  public async deleteWorkExperience(userId: UUID, id: UUID): Promise<void> {
    this.ctx.getState().workExperience[userId] = (this.ctx.getState().workExperience[userId] ?? []).filter(
      (e) => e.id !== id,
    );
    this.ctx.save();
  }

  public async getProjects(userId: UUID): Promise<ProjectRecord[]> {
    return this.ctx.getState().projects[userId] ?? [];
  }

  public async saveProject(userId: UUID, record: Omit<ProjectRecord, 'id' | 'userId'>): Promise<ProjectRecord> {
    const item: ProjectRecord = { ...record, id: createId(), userId };
    const list = this.ctx.getState().projects[userId] ?? [];
    this.ctx.getState().projects[userId] = [item, ...list];
    this.ctx.save();
    return item;
  }

  public async deleteProject(userId: UUID, id: UUID): Promise<void> {
    this.ctx.getState().projects[userId] = (this.ctx.getState().projects[userId] ?? []).filter(
      (p) => p.id !== id,
    );
    this.ctx.save();
  }

  public async getCertifications(userId: UUID): Promise<CertificationRecord[]> {
    return this.ctx.getState().certifications[userId] ?? [];
  }

  public async saveCertification(
    userId: UUID,
    record: Omit<CertificationRecord, 'id' | 'userId'>,
  ): Promise<CertificationRecord> {
    const item: CertificationRecord = { ...record, id: createId(), userId };
    const list = this.ctx.getState().certifications[userId] ?? [];
    this.ctx.getState().certifications[userId] = [item, ...list];
    this.ctx.save();
    return item;
  }

  public async deleteCertification(userId: UUID, id: UUID): Promise<void> {
    this.ctx.getState().certifications[userId] = (this.ctx.getState().certifications[userId] ?? []).filter(
      (c) => c.id !== id,
    );
    this.ctx.save();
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

  public async updateApplicationDetails(
    userId: UUID,
    applicationId: UUID,
    patch: { notes?: string | null; followUpDate?: string | null },
  ): Promise<JobApplication> {
    const apps = this.ctx.getState().applications[userId] ?? [];
    const target = apps.find((a) => a.id === applicationId);
    if (!target) throw new Error('Application not found');
    if (patch.notes !== undefined) target.notes = patch.notes;
    if (patch.followUpDate !== undefined) target.followUpDate = patch.followUpDate;
    target.updatedAt = this.ctx.now().toISOString();
    this.ctx.save();
    return target;
  }

  public async setPrimaryResume(userId: UUID, resumeId: UUID): Promise<void> {
    const list = this.ctx.getState().resumes[userId] ?? [];
    for (const r of list) {
      r.isPrimary = r.id === resumeId;
    }
    this.ctx.save();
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
      isSaved: job.isSaved ?? false,
      isShortlisted: job.isShortlisted ?? false,
      discoveredAt: this.ctx.now().toISOString(),
    };
    this.ctx.getState().discoveredJobs[job.userId] = [created, ...list];
    this.ctx.save();
    return created;
  }

  public async updateJobFlags(
    userId: UUID,
    jobId: UUID,
    flags: { isSaved?: boolean; isShortlisted?: boolean },
  ): Promise<void> {
    const list = this.ctx.getState().discoveredJobs[userId] ?? [];
    const target = list.find((j) => j.id === jobId);
    if (target) {
      if (flags.isSaved !== undefined) target.isSaved = flags.isSaved;
      if (flags.isShortlisted !== undefined) target.isShortlisted = flags.isShortlisted;
      this.ctx.save();
    }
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

      // Count active reserved/uncertain slots belonging to OTHER jobs today
      const reservations = (this.ctx.getState().quotaReservations ??= {});
      const userReservations = (reservations[input.userId] ??= []);
      const otherActiveReserved = userReservations.filter(
        (r) =>
          r.usageDate === usageDate &&
          r.discoveredJobId !== input.discoveredJobId &&
          (r.status === 'reserved' || r.status === 'uncertain'),
      ).length;

      if (usage.submittedCount + otherActiveReserved >= effectiveLimit) {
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
        platform: job.platform,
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

      const existingRes = userReservations.find((r) => r.discoveredJobId === job.id);
      if (existingRes) {
        existingRes.status = 'committed';
      }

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

  public async reserveQuotaSlot(
    userId: UUID,
    discoveredJobId: UUID,
    timezone: string,
  ): Promise<{ reserved: boolean; reservation?: QuotaReservation; reason?: string }> {
    return this.ctx.withTransactionLock(async () => {
      const tz = resolveTimezone(timezone || this.ctx.getState().profiles[userId]?.timezone);
      const now = this.ctx.now();
      const usageDate = getLocalCalendarDate(now, tz);
      const usage = await this.getDailyUsage(userId, tz);

      const reservations = (this.ctx.getState().quotaReservations ??= {});
      const userReservations = (reservations[userId] ??= []);
      const activeReserved = userReservations.filter(
        (r) =>
          r.usageDate === usageDate &&
          r.discoveredJobId !== discoveredJobId &&
          (r.status === 'reserved' || r.status === 'uncertain'),
      ).length;

      if (usage.submittedCount + activeReserved >= usage.dailyLimit) {
        return { reserved: false, reason: 'quota_exhausted' };
      }

      let existing = userReservations.find((r) => r.discoveredJobId === discoveredJobId);
      if (existing) {
        existing.status = 'reserved';
        existing.usageDate = usageDate;
        existing.timezone = tz;
      } else {
        existing = {
          id: createId(),
          userId,
          discoveredJobId,
          usageDate,
          timezone: tz,
          status: 'reserved',
          createdAt: now.toISOString(),
        };
        userReservations.push(existing);
      }
      this.ctx.save();
      return { reserved: true, reservation: { ...existing } };
    });
  }

  public async releaseQuotaSlot(userId: UUID, discoveredJobId: UUID): Promise<void> {
    return this.ctx.withTransactionLock(async () => {
      const reservations = (this.ctx.getState().quotaReservations ??= {});
      const userReservations = reservations[userId] ?? [];
      const target = userReservations.find((r) => r.discoveredJobId === discoveredJobId);
      if (target) {
        target.status = 'released';
        this.ctx.save();
      }
    });
  }

  public async markQuotaUncertain(userId: UUID, discoveredJobId: UUID): Promise<void> {
    return this.ctx.withTransactionLock(async () => {
      const reservations = (this.ctx.getState().quotaReservations ??= {});
      const userReservations = reservations[userId] ?? [];
      const target = userReservations.find((r) => r.discoveredJobId === discoveredJobId);
      if (target) {
        target.status = 'uncertain';
        this.ctx.save();
      }
    });
  }

  public async listQuotaReservations(userId: UUID, timezone: string): Promise<QuotaReservation[]> {
    const tz = resolveTimezone(timezone || this.ctx.getState().profiles[userId]?.timezone);
    const usageDate = getLocalCalendarDate(this.ctx.now(), tz);
    const reservations = this.ctx.getState().quotaReservations?.[userId] ?? [];
    return reservations.filter((r) => r.usageDate === usageDate);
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

  public async updateApplicationDetails(
    userId: UUID,
    applicationId: UUID,
    patch: { notes?: string | null; followUpDate?: string | null },
  ): Promise<JobApplication> {
    const apps = this.ctx.getState().applications[userId] ?? [];
    const target = apps.find((a) => a.id === applicationId);
    if (!target) throw new Error('Application not found');
    if (patch.notes !== undefined) target.notes = patch.notes;
    if (patch.followUpDate !== undefined) target.followUpDate = patch.followUpDate;
    target.updatedAt = this.ctx.now().toISOString();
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
      jobsShortlisted: jobs.filter((j) => j.isShortlisted).length,
      applicationsSubmitted: submitted,
      applicationsPending: apps.filter((a) =>
        ['Discovered', 'Evaluated', 'Awaiting Approval', 'Applied'].includes(a.status),
      ).length,
      applicationsRemaining: Math.max(0, usage.dailyLimit - usage.submittedCount),
      responsesReceived: responses.length,
      interviewsScheduled: apps.filter((a) => a.status === 'Interview').length,
      rejections: apps.filter((a) => a.status === 'Rejected').length,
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
      followUpReminder: true,
      dailySummary: true,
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

export class LocalSchedulerRepository implements ISchedulerRepository {
  constructor(private readonly ctx: LocalStoreContext) {}

  public async getSchedule(userId: UUID): Promise<AutomationSchedule> {
    const existing = this.ctx.getState().automationSchedules[userId];
    if (existing) return existing;
    const created: AutomationSchedule = {
      id: createId(),
      userId,
      enabled: false,
      cadence: 'daily',
      runTimeLocal: '09:00',
      timezone: DEFAULT_TIMEZONE,
      locationFilters: [],
      minMatchScore: 70,
      maxDailyLimit: DAILY_APPLICATION_LIMIT,
      lastRunAt: null,
      nextRunAt: null,
      updatedAt: this.ctx.now().toISOString(),
    };
    this.ctx.getState().automationSchedules[userId] = created;
    this.ctx.save();
    return created;
  }

  public async upsertSchedule(userId: UUID, patch: Partial<AutomationSchedule>): Promise<AutomationSchedule> {
    const current = await this.getSchedule(userId);
    const updated: AutomationSchedule = {
      ...current,
      ...patch,
      maxDailyLimit: Math.min(patch.maxDailyLimit ?? current.maxDailyLimit, DAILY_APPLICATION_LIMIT),
      updatedAt: this.ctx.now().toISOString(),
    };
    this.ctx.getState().automationSchedules[userId] = updated;
    this.ctx.save();
    return updated;
  }

  public async listRuns(userId: UUID, limit = 20): Promise<AutomationRun[]> {
    return (this.ctx.getState().automationRuns[userId] ?? []).slice(0, limit);
  }

  public async recordRun(run: Omit<AutomationRun, 'id'>): Promise<AutomationRun> {
    const list = (this.ctx.getState().automationRuns[run.userId] ??= []);
    const created: AutomationRun = { ...run, id: createId() };
    list.unshift(created);
    this.ctx.save();
    return created;
  }
}

export class LocalSubmissionRepository implements ISubmissionRepository {
  constructor(private readonly ctx: LocalStoreContext) {}

  public async listPreparedApplications(userId: UUID): Promise<PreparedApplication[]> {
    return this.ctx.getState().preparedApplications[userId] ?? [];
  }

  public async getPreparedByJobId(userId: UUID, discoveredJobId: UUID): Promise<PreparedApplication | null> {
    const list = this.ctx.getState().preparedApplications[userId] ?? [];
    return list.find((p) => p.discoveredJobId === discoveredJobId) ?? null;
  }

  public async upsertPreparedApplication(
    input: Omit<PreparedApplication, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<PreparedApplication> {
    const nowIso = this.ctx.now().toISOString();
    const list = (this.ctx.getState().preparedApplications[input.userId] ??= []);
    const existing = list.find((p) => p.discoveredJobId === input.discoveredJobId);
    if (existing) {
      Object.assign(existing, input, { updatedAt: nowIso });
      this.ctx.save();
      return existing;
    }
    const created: PreparedApplication = {
      ...input,
      id: createId(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    list.unshift(created);
    this.ctx.save();
    return created;
  }

  public async updatePreparedApplication(
    userId: UUID,
    id: UUID,
    patch: Partial<PreparedApplication>,
  ): Promise<PreparedApplication> {
    const list = this.ctx.getState().preparedApplications[userId] ?? [];
    const target = list.find((p) => p.id === id);
    if (!target) throw new Error('Prepared application not found');
    Object.assign(target, patch, { updatedAt: this.ctx.now().toISOString() });
    this.ctx.save();
    return target;
  }

  public async listATSIntegrations(userId: UUID): Promise<ATSIntegrationConfig[]> {
    return this.ctx.getState().atsIntegrations[userId] ?? [];
  }

  public async upsertATSIntegration(
    userId: UUID,
    config: Omit<ATSIntegrationConfig, 'id' | 'userId' | 'updatedAt'>,
  ): Promise<ATSIntegrationConfig> {
    const list = (this.ctx.getState().atsIntegrations[userId] ??= []);
    const nowIso = this.ctx.now().toISOString();
    const existing = list.find((i) => i.provider === config.provider);
    if (existing) {
      Object.assign(existing, config, { updatedAt: nowIso });
      this.ctx.save();
      return existing;
    }
    const created: ATSIntegrationConfig = {
      ...config,
      id: createId(),
      userId,
      updatedAt: nowIso,
    };
    list.push(created);
    this.ctx.save();
    return created;
  }

  public async getEmailConnection(userId: UUID): Promise<EmailConnectionConfig | null> {
    return this.ctx.getState().emailConnections[userId] ?? null;
  }

  public async upsertEmailConnection(
    userId: UUID,
    config: Omit<EmailConnectionConfig, 'id' | 'userId' | 'updatedAt'>,
  ): Promise<EmailConnectionConfig> {
    const existing = this.ctx.getState().emailConnections[userId];
    const saved: EmailConnectionConfig = {
      ...config,
      id: existing?.id ?? createId(),
      userId,
      updatedAt: this.ctx.now().toISOString(),
    };
    this.ctx.getState().emailConnections[userId] = saved;
    this.ctx.save();
    return saved;
  }

  public async recordSubmissionAudit(
    audit: Omit<SubmissionAuditRecord, 'id' | 'createdAt'>,
  ): Promise<SubmissionAuditRecord> {
    const list = (this.ctx.getState().submissionAudits[audit.userId] ??= []);
    const created: SubmissionAuditRecord = {
      ...audit,
      id: createId(),
      createdAt: this.ctx.now().toISOString(),
    };
    list.unshift(created);
    this.ctx.save();
    return created;
  }

  public async listSubmissionAudits(userId: UUID, limit = 30): Promise<SubmissionAuditRecord[]> {
    return (this.ctx.getState().submissionAudits[userId] ?? []).slice(0, limit);
  }
}

export class LocalPortalConnectionRepository implements IPortalConnectionRepository {
  constructor(private readonly ctx: LocalStoreContext) {}

  public async listPortalConnections(userId: UUID): Promise<PortalAgentStatusReport[]> {
    const map = this.ctx.getState().portalConnections?.[userId] ?? {};
    return Object.values(map);
  }

  public async getPortalConnection(userId: UUID, portal: JobPlatform): Promise<PortalAgentStatusReport | null> {
    return this.ctx.getState().portalConnections?.[userId]?.[portal] ?? null;
  }

  public async upsertPortalConnection(
    userId: UUID,
    report: PortalAgentStatusReport,
  ): Promise<PortalAgentStatusReport> {
    const all = (this.ctx.getState().portalConnections ??= {});
    const userMap = (all[userId] ??= {});
    const saved: PortalAgentStatusReport = { ...report };
    userMap[report.portal] = saved;
    this.ctx.save();
    return saved;
  }
}
