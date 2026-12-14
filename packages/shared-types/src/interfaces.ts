import type {
  AgentMessage,
  AgentSettings,
  AppNotification,
  ApplicationEvent,
  ApplicationResponseRecord,
  DailyApplicationUsage,
  DashboardKpis,
  DiscoveredJob,
  EducationRecord,
  ExtensionConnection,
  JobApplication,
  JobMatchResult,
  JobPlatform,
  NotificationPreferences,
  ParsedResumeData,
  ResumeRecord,
  UserJobPreferences,
  UserProfile,
  UUID,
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
  getPreferences(userId: UUID): Promise<UserJobPreferences | null>;
  upsertPreferences(userId: UUID, prefs: Partial<UserJobPreferences>): Promise<UserJobPreferences>;
}

export interface IResumeRepository {
  listResumes(userId: UUID): Promise<ResumeRecord[]>;
  getPrimaryResume(userId: UUID): Promise<ResumeRecord | null>;
  saveResume(input: Omit<ResumeRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<ResumeRecord>;
  updateParsedData(userId: UUID, resumeId: UUID, parsedData: ParsedResumeData): Promise<ResumeRecord>;
  deleteResume(userId: UUID, resumeId: UUID): Promise<void>;
}

export interface IJobRepository {
  listDiscoveredJobs(userId: UUID): Promise<Array<DiscoveredJob & { match?: JobMatchResult | null }>>;
  upsertDiscoveredJob(job: Omit<DiscoveredJob, 'id' | 'discoveredAt'>): Promise<DiscoveredJob>;
  saveMatchResult(result: Omit<JobMatchResult, 'id' | 'evaluatedAt'>): Promise<JobMatchResult>;
}

export interface IApplicationRepository {
  listApplications(userId: UUID): Promise<JobApplication[]>;
  listEvents(userId: UUID, limit?: number): Promise<ApplicationEvent[]>;
  submitApplicationAtomic(input: SubmitApplicationInput): Promise<SubmitApplicationResult>;
  updateApplicationStatus(userId: UUID, applicationId: UUID, status: ApplicationStatus, note?: string): Promise<JobApplication>;
  recordEvent(event: Omit<ApplicationEvent, 'id' | 'createdAt'>): Promise<ApplicationEvent>;
  listResponses(userId: UUID): Promise<ApplicationResponseRecord[]>;
  addResponse(response: Omit<ApplicationResponseRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<ApplicationResponseRecord>;
  getDashboardKpis(userId: UUID, timezone: string): Promise<DashboardKpis>;
}

export interface IDailyLimitRepository {
  getDailyUsage(userId: UUID, timezone: string): Promise<DailyApplicationUsage>;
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
