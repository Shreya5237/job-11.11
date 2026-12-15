import type {
  AgentMessage,
  AgentSettings,
  AppNotification,
  ApplicationEvent,
  ApplicationResponseRecord,
  ATSIntegrationConfig,
  ATSProviderName,
  ATSPublishedJobRequirement,
  AutomationRun,
  AutomationSchedule,
  CertificationRecord,
  DailyApplicationUsage,
  DashboardKpis,
  DiscoveredJob,
  EducationRecord,
  EmailConnectionConfig,
  ExtensionConnection,
  JobApplication,
  JobMatchResult,
  JobPlatform,
  NotificationPreferences,
  ParsedResumeData,
  PolicyDecision,
  PortalAgentStatusReport,
  PortalCapability,
  PreparedApplication,
  ProjectRecord,
  QuotaReservation,
  ResumeRecord,
  SubmissionAuditRecord,
  SubmissionMode,
  UserJobPreferences,
  UserProfile,
  UUID,
  WorkExperienceRecord,
} from './entities.js';
import type { ApplicationStatus } from './constants.js';

export interface StructuredAICompletionRequest<TSchema = unknown> {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
  responseFormat?: 'json' | 'text';
  schemaName?: string;
  schemaHint?: TSchema;
}

export interface AICompletionResult {
  content: string;
  model: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

/**
 * Open/Closed & Dependency Inversion interface for AI Models.
 * NVIDIA Nemotron is the v1 implementation; future models implement this contract.
 */
export interface AIModelProvider {
  readonly providerName: string;
  readonly modelId: string;
  complete(request: StructuredAICompletionRequest): Promise<AICompletionResult>;
  completeJson<T>(
    request: StructuredAICompletionRequest,
    validator: (raw: unknown) => T,
  ): Promise<{ data: T; raw: AICompletionResult }>;
}

/**
 * Open/Closed interface for Job Platforms (LinkedIn in v1).
 */
export interface JobPlatformProvider {
  readonly platform: JobPlatform;
  normalizeJobUrl(url: string): string;
  extractExternalJobId(url: string): string | null;
  isSupportedJobPage(url: string): boolean;
}

/**
 * Open/Closed interface for Resume Parsers.
 */
export interface ResumeParserProvider {
  readonly supportedMimeTypes: readonly string[];
  extractText(file: { name: string; type: string; arrayBuffer: () => Promise<ArrayBuffer> }): Promise<string>;
  parseStructured(rawText: string): Promise<ParsedResumeData>;
}

/**
 * Open/Closed interface for Notification Delivery.
 */
export interface NotificationProvider {
  send(notification: Omit<AppNotification, 'id' | 'createdAt' | 'read'>): Promise<AppNotification>;
}

export interface SubmitApplicationInput {
  userId: UUID;
  discoveredJobId: UUID;
  resumeId?: UUID | null;
  timezone: string;
}

export interface SubmitApplicationResult {
  accepted: boolean;
  reason?: 'daily_limit_reached' | 'duplicate_application' | 'validation_error';
  application?: JobApplication;
  usage: DailyApplicationUsage;
}

export interface IProfileRepository {
  getProfile(userId: UUID): Promise<UserProfile | null>;
  upsertProfile(profile: Partial<UserProfile> & { userId: UUID }): Promise<UserProfile>;
  getEducation(userId: UUID): Promise<EducationRecord[]>;
  saveEducation(userId: UUID, record: Omit<EducationRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<EducationRecord>;
  deleteEducation?(userId: UUID, id: UUID): Promise<void>;
  getWorkExperience?(userId: UUID): Promise<WorkExperienceRecord[]>;
  saveWorkExperience?(userId: UUID, record: Omit<WorkExperienceRecord, 'id' | 'userId'>): Promise<WorkExperienceRecord>;
  deleteWorkExperience?(userId: UUID, id: UUID): Promise<void>;
  getProjects?(userId: UUID): Promise<ProjectRecord[]>;
  saveProject?(userId: UUID, record: Omit<ProjectRecord, 'id' | 'userId'>): Promise<ProjectRecord>;
  deleteProject?(userId: UUID, id: UUID): Promise<void>;
  getCertifications?(userId: UUID): Promise<CertificationRecord[]>;
  saveCertification?(userId: UUID, record: Omit<CertificationRecord, 'id' | 'userId'>): Promise<CertificationRecord>;
  deleteCertification?(userId: UUID, id: UUID): Promise<void>;
  getPreferences(userId: UUID): Promise<UserJobPreferences | null>;
  upsertPreferences(userId: UUID, prefs: Partial<UserJobPreferences>): Promise<UserJobPreferences>;
}

export interface IResumeRepository {
  listResumes(userId: UUID): Promise<ResumeRecord[]>;
  getPrimaryResume(userId: UUID): Promise<ResumeRecord | null>;
  saveResume(input: Omit<ResumeRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<ResumeRecord>;
  setPrimaryResume?(userId: UUID, resumeId: UUID): Promise<void>;
  updateParsedData(userId: UUID, resumeId: UUID, parsedData: ParsedResumeData): Promise<ResumeRecord>;
  deleteResume(userId: UUID, resumeId: UUID): Promise<void>;
}

export interface IJobRepository {
  listDiscoveredJobs(userId: UUID): Promise<Array<DiscoveredJob & { match?: JobMatchResult | null }>>;
  upsertDiscoveredJob(job: Omit<DiscoveredJob, 'id' | 'discoveredAt'>): Promise<DiscoveredJob>;
  updateJobFlags?(userId: UUID, jobId: UUID, flags: { isSaved?: boolean; isShortlisted?: boolean }): Promise<void>;
  saveMatchResult(result: Omit<JobMatchResult, 'id' | 'evaluatedAt'>): Promise<JobMatchResult>;
}

export interface IApplicationRepository {
  listApplications(userId: UUID): Promise<JobApplication[]>;
  listEvents(userId: UUID, limit?: number): Promise<ApplicationEvent[]>;
  submitApplicationAtomic(input: SubmitApplicationInput): Promise<SubmitApplicationResult>;
  updateApplicationStatus(userId: UUID, applicationId: UUID, status: ApplicationStatus, note?: string): Promise<JobApplication>;
  updateApplicationDetails?(
    userId: UUID,
    applicationId: UUID,
    patch: { notes?: string | null; followUpDate?: string | null },
  ): Promise<JobApplication>;
  recordEvent(event: Omit<ApplicationEvent, 'id' | 'createdAt'>): Promise<ApplicationEvent>;
  listResponses(userId: UUID): Promise<ApplicationResponseRecord[]>;
  addResponse(response: Omit<ApplicationResponseRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<ApplicationResponseRecord>;
  getDashboardKpis(userId: UUID, timezone: string): Promise<DashboardKpis>;
}

export interface ISchedulerRepository {
  getSchedule(userId: UUID): Promise<AutomationSchedule>;
  upsertSchedule(userId: UUID, patch: Partial<AutomationSchedule>): Promise<AutomationSchedule>;
  listRuns(userId: UUID, limit?: number): Promise<AutomationRun[]>;
  recordRun(run: Omit<AutomationRun, 'id'>): Promise<AutomationRun>;
}

/**
 * Mode A: Authorized ATS Connector contract (Greenhouse, Lever, Ashby).
 * Separates public job discovery from credentialed submission permission.
 */
export interface ATSConnector {
  readonly provider: ATSProviderName;
  discoverPublishedJobs(boardToken: string): Promise<ATSPublishedJobRequirement[]>;
  submitApplication(input: {
    boardToken: string;
    externalJobId: string;
    candidate: {
      fullName: string;
      email: string;
      phone?: string | null;
      resumeFileName: string;
      resumeText?: string | null;
    };
    coverLetter: string;
    answers: Array<{ questionId: string; answer: string }>;
    idempotencyKey: string;
  }): Promise<{ verifiedSubmitted: boolean; confirmationId?: string; failureReason?: string }>;
}

export interface ISubmissionRepository {
  listPreparedApplications(userId: UUID): Promise<PreparedApplication[]>;
  getPreparedByJobId(userId: UUID, discoveredJobId: UUID): Promise<PreparedApplication | null>;
  upsertPreparedApplication(
    input: Omit<PreparedApplication, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<PreparedApplication>;
  updatePreparedApplication(
    userId: UUID,
    id: UUID,
    patch: Partial<PreparedApplication>,
  ): Promise<PreparedApplication>;
  listATSIntegrations(userId: UUID): Promise<ATSIntegrationConfig[]>;
  upsertATSIntegration(
    userId: UUID,
    config: Omit<ATSIntegrationConfig, 'id' | 'userId' | 'updatedAt'>,
  ): Promise<ATSIntegrationConfig>;
  getEmailConnection(userId: UUID): Promise<EmailConnectionConfig | null>;
  upsertEmailConnection(
    userId: UUID,
    config: Omit<EmailConnectionConfig, 'id' | 'userId' | 'updatedAt'>,
  ): Promise<EmailConnectionConfig>;
  recordSubmissionAudit(audit: Omit<SubmissionAuditRecord, 'id' | 'createdAt'>): Promise<SubmissionAuditRecord>;
  listSubmissionAudits(userId: UUID, limit?: number): Promise<SubmissionAuditRecord[]>;
}

export interface IDailyLimitRepository {
  getDailyUsage(userId: UUID, timezone: string): Promise<DailyApplicationUsage>;
  reserveQuotaSlot?(userId: UUID, discoveredJobId: UUID, timezone: string): Promise<{ reserved: boolean; reservation?: QuotaReservation; reason?: string }>;
  releaseQuotaSlot?(userId: UUID, discoveredJobId: UUID): Promise<void>;
  markQuotaUncertain?(userId: UUID, discoveredJobId: UUID): Promise<void>;
  listQuotaReservations?(userId: UUID, timezone: string): Promise<QuotaReservation[]>;
}

/**
 * Unified PortalAgent contract (LinkedIn, Naukri, and future portals).
 */
export interface PortalAgent {
  readonly portal: JobPlatform;
  getCapabilities(): PortalCapability[];
  getConnectionStatus(userId: UUID): Promise<PortalAgentStatusReport>;
  discoverJobs(input: {
    userId: UUID;
    rawJobs: Array<Omit<DiscoveredJob, 'id' | 'userId' | 'discoveredAt' | 'platform'>>;
  }): Promise<DiscoveredJob[]>;
  extractJob(input: { url: string; rawTitle?: string; rawCompany?: string; rawDescription?: string; rawLocation?: string | null; rawSalary?: string | null; rawExperience?: string | null }): Promise<{
    externalJobId: string;
    canonicalUrl: string;
    title: string;
    company: string;
    location: string | null;
    salaryText: string | null;
    experienceRequirements: string | null;
    applicationType: DiscoveredJob['applicationType'];
    description: string;
  }>;
  prepareApplication(input: { userId: UUID; job: DiscoveredJob; match?: JobMatchResult | null; recipientEmail?: string | null }): Promise<PreparedApplication>;
  getSubmissionRequirements(job: DiscoveredJob): Promise<{
    applicationType: DiscoveredJob['applicationType'];
    policyDecision: PolicyDecision;
    recommendedChannel: SubmissionMode;
    requiredUserAction: string;
  }>;
  executePermittedAction(input: {
    userId: UUID;
    preparedId: UUID;
    timezone: string;
    browserSubmissionConfirmed?: boolean;
  }): Promise<{ prepared: PreparedApplication; submitted: boolean; message: string }>;
  verifyApplication(userId: UUID, discoveredJobId: UUID): Promise<{
    verifiedSubmitted: boolean;
    status: string;
    evidence?: string;
  }>;
}

export interface IAgentRepository {
  getSettings(userId: UUID): Promise<AgentSettings>;
  updateSettings(userId: UUID, patch: Partial<AgentSettings>): Promise<AgentSettings>;
  listMessages(userId: UUID, limit?: number): Promise<AgentMessage[]>;
  appendMessage(message: Omit<AgentMessage, 'id' | 'createdAt'>): Promise<AgentMessage>;
}

export interface INotificationRepository {
  listNotifications(userId: UUID): Promise<AppNotification[]>;
  markAsRead(userId: UUID, notificationId: UUID): Promise<void>;
  markAllAsRead(userId: UUID): Promise<void>;
  createNotification(input: Omit<AppNotification, 'id' | 'createdAt' | 'read'>): Promise<AppNotification>;
  getPreferences(userId: UUID): Promise<NotificationPreferences>;
  updatePreferences(userId: UUID, patch: Partial<NotificationPreferences>): Promise<NotificationPreferences>;
}

export interface IExtensionRepository {
  getConnection(userId: UUID): Promise<ExtensionConnection | null>;
  upsertConnection(connection: Omit<ExtensionConnection, 'id' | 'updatedAt'>): Promise<ExtensionConnection>;
}

export interface IPortalConnectionRepository {
  listPortalConnections(userId: UUID): Promise<PortalAgentStatusReport[]>;
  getPortalConnection(userId: UUID, portal: JobPlatform): Promise<PortalAgentStatusReport | null>;
  upsertPortalConnection(
    userId: UUID,
    report: PortalAgentStatusReport,
  ): Promise<PortalAgentStatusReport>;
}
