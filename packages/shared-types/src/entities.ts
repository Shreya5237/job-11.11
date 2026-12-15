import type { ApplicationStatus, MatchClassification, ScoringWeights } from './constants.js';

export type UUID = string;

export interface UserProfile {
  id: UUID;
  userId: UUID;
  fullName: string;
  email: string;
  phone?: string | null;
  headline?: string | null;
  noticePeriodDays?: number | null;
  noticePeriodLabel?: string | null;
  timezone: string;
  onboardingStep: number;
  onboardingCompleted: boolean;
  samboActivated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EducationRecord {
  id: UUID;
  userId: UUID;
  college: string;
  degree: string;
  specialization?: string | null;
  graduationYear?: number | null;
  academicStatus?: string | null;
  cgpaOrPercentage?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkExperienceRecord {
  id: UUID;
  userId: UUID;
  company: string;
  roleTitle: string;
  experienceType: 'Internship' | 'Full-time' | 'Part-time' | 'Contract' | 'Freelance';
  startDate?: string | null;
  endDate?: string | null;
  isCurrent: boolean;
  description?: string | null;
}

export interface ProjectRecord {
  id: UUID;
  userId: UUID;
  title: string;
  description?: string | null;
  technologies: string[];
  url?: string | null;
}

export interface CertificationRecord {
  id: UUID;
  userId: UUID;
  name: string;
  issuer?: string | null;
  issueYear?: number | null;
}

export interface ParsedResumeData {
  fullName?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  college?: string | null;
  degree?: string | null;
  specialization?: string | null;
  graduationYear?: number | null;
  cgpa?: string | null;
  programmingLanguages: string[];
  technicalSkills: string[];
  frameworks: string[];
  databases: string[];
  tools: string[];
  projects: Array<{ title: string; description?: string; technologies?: string[] }>;
  internships: Array<{ company: string; role: string; duration?: string; description?: string }>;
  workExperience: Array<{ company: string; role: string; duration?: string; description?: string }>;
  certifications: string[];
  achievements: string[];
  rawSummary?: string | null;
}

export interface ResumeRecord {
  id: UUID;
  userId: UUID;
  fileName: string;
  fileType: 'PDF' | 'DOC' | 'DOCX' | 'TXT';
  storagePath: string;
  fileSizeBytes: number;
  rawText?: string | null;
  parsedData: ParsedResumeData;
  isPrimary: boolean;
  targetJobId?: UUID | null;
  userApproved?: boolean;
  versionIdentifier?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserJobPreferences {
  id: UUID;
  userId: UUID;
  roles: string[];
  customRoles: string[];
  employmentTypes: string[];
  experienceLevel: string;
  locations: string[];
  workPreferences: string[];
  fullTimeSalaryRange?: string | null;
  internshipStipendRange?: string | null;
  customSalaryExpectation?: string | null;
  preferredIndustries: string[];
  preferredCompanySizes: string[];
  requiredTechnologies: string[];
  technologiesToLearn: string[];
  excludedCompanies: string[];
  excludedJobTypes: string[];
  otherPreferences?: string | null;
  minimumMatchScore: number;
  updatedAt: string;
}

export type AgentStatus = 'active' | 'paused' | 'inactive';

export interface AgentSettings {
  id: UUID;
  userId: UUID;
  status: AgentStatus;
  dailyLimit: number;
  requireApprovalBeforeSubmit: boolean;
  scoringWeights: ScoringWeights;
  modelIdentifier: string;
  updatedAt: string;
}

export type JobPlatform = 'linkedin' | 'naukri' | 'indeed' | 'career_page' | 'other';

export type JobApplicationType = 'native' | 'external_ats' | 'email' | 'browser_assisted' | 'manual';

export interface DiscoveredJob {
  id: UUID;
  userId: UUID;
  platform: JobPlatform;
  externalJobId: string;
  jobUrl: string;
  title: string;
  company: string;
  location?: string | null;
  employmentType?: string | null;
  workMode?: string | null;
  experienceRequirements?: string | null;
  salaryText?: string | null;
  description: string;
  requiredQualifications: string[];
  requiredTechnicalSkills: string[];
  preferredSkills: string[];
  responsibilities: string[];
  applicationType?: JobApplicationType;
  canonicalKey?: string | null;
  postedAt?: string | null;
  expiresAt?: string | null;
  isSaved?: boolean;
  isShortlisted?: boolean;
  discoveredAt: string;
}

export interface JobMatchBreakdown {
  technicalSkillsScore: number;
  roleRelevanceScore: number;
  experienceCompatibilityScore: number;
  educationalEligibilityScore: number;
  locationCompatibilityScore: number;
  employmentPreferenceScore: number;
  salaryCompatibilityScore?: number;
}

export interface JobMatchResult {
  id: UUID;
  userId: UUID;
  discoveredJobId: UUID;
  matchScore: number;
  classification: MatchClassification;
  matchingSkills: string[];
  missingSkills: string[];
  experienceCompatibility: string;
  educationCompatibility: string;
  locationCompatibility: string;
  explanation: string;
  recommendation: string;
  breakdown: JobMatchBreakdown;
  evaluatedAt: string;
}

export interface JobApplication {
  id: UUID;
  userId: UUID;
  discoveredJobId: UUID;
  resumeId?: UUID | null;
  externalJobId: string;
  platform?: JobPlatform;
  jobTitle: string;
  company: string;
  location?: string | null;
  employmentType?: string | null;
  matchScore?: number | null;
  status: ApplicationStatus;
  linkedinUrl: string;
  notes?: string | null;
  followUpDate?: string | null;
  appliedAt?: string | null;
  failureReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationEvent {
  id: UUID;
  userId: UUID;
  applicationId?: UUID | null;
  discoveredJobId?: UUID | null;
  eventType:
  | 'job_discovered'
  | 'job_evaluated'
  | 'match_generated'
  | 'awaiting_approval'
  | 'application_submitted'
  | 'application_failed'
  | 'response_received'
  | 'status_updated';
  title: string;
  description?: string | null;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export type ResponseSource = 'verified_linkedin' | 'user_entered';

export interface ApplicationResponseRecord {
  id: UUID;
  userId: UUID;
  applicationId: UUID;
  responseType: 'Recruiter Response' | 'Assessment Invitation' | 'Interview Invitation' | 'Rejection' | 'General Update';
  source: ResponseSource;
  notes?: string | null;
  interviewDate?: string | null;
  interviewLinkOrLocation?: string | null;
  followUpDate?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DailyApplicationUsage {
  id: UUID;
  userId: UUID;
  usageDate: string; // YYYY-MM-DD in user's local timezone
  timezone: string;
  submittedCount: number;
  dailyLimit: number;
  nextResetAt: string;
}

export type ExtensionConnectionState =
  | 'Connected'
  | 'Disconnected'
  | 'LinkedIn Session Available'
  | 'Needs Attention';

export interface ExtensionConnection {
  id: UUID;
  userId: UUID;
  extensionVersion: string;
  connectionState: ExtensionConnectionState;
  linkedinSessionDetected: boolean;
  lastSyncAt?: string | null;
  updatedAt: string;
}

export type NotificationType =
  | 'high_match_job'
  | 'application_submitted'
  | 'application_failed'
  | 'daily_limit_reached'
  | 'linkedin_session_unavailable'
  | 'extension_disconnected'
  | 'approval_required'
  | 'verified_response'
  | 'interview_scheduled'
  | 'follow_up_reminder'
  | 'daily_summary';

export interface AppNotification {
  id: UUID;
  userId: UUID;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  actionUrl?: string | null;
  createdAt: string;
}

export interface NotificationPreferences {
  userId: UUID;
  highMatchJob: boolean;
  applicationSubmitted: boolean;
  applicationFailed: boolean;
  dailyLimitReached: boolean;
  linkedinSessionUnavailable: boolean;
  extensionDisconnected: boolean;
  approvalRequired: boolean;
  verifiedResponse: boolean;
  interviewScheduled: boolean;
  followUpReminder?: boolean;
  dailySummary?: boolean;
}

export interface AgentMessage {
  id: UUID;
  conversationId: UUID;
  userId: UUID;
  role: 'user' | 'assistant' | 'system';
  content: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface AutomationSchedule {
  id: UUID;
  userId: UUID;
  enabled: boolean;
  cadence: 'daily' | 'weekdays' | 'manual';
  runTimeLocal: string;
  timezone: string;
  locationFilters: string[];
  minMatchScore: number;
  maxDailyLimit: number;
  lastRunAt?: string | null;
  nextRunAt?: string | null;
  updatedAt: string;
}

export interface AutomationRun {
  id: UUID;
  userId: UUID;
  scheduleId?: UUID | null;
  triggerType: 'scheduled' | 'manual';
  status: 'completed' | 'paused' | 'failed' | 'blocked';
  jobsProcessed: number;
  matchesFound: number;
  summary?: string | null;
  errorMessage?: string | null;
  startedAt: string;
  completedAt?: string | null;
}

export interface DashboardKpis {
  totalJobsDiscovered: number;
  jobsMatched: number;
  jobsShortlisted?: number;
  applicationsSubmitted: number;
  applicationsPending?: number;
  applicationsRemaining: number;
  responsesReceived: number;
  interviewsScheduled: number;
  rejections?: number;
}

export interface PreferenceUpdateProposal {
  roles?: string[];
  locations?: string[];
  employmentTypes?: string[];
  experienceLevel?: string;
  fullTimeSalaryRange?: string;
  minimumMatchScore?: number;
  noticePeriodLabel?: string;
  summary: string;
}

export type PolicyDecision =
  | 'API_SUBMISSION_ALLOWED'
  | 'EMAIL_APPROVAL_REQUIRED'
  | 'BROWSER_ASSISTED_ONLY'
  | 'MANUAL_HANDOFF_REQUIRED'
  | 'BLOCKED';

export type SubmissionMode = 'ats_api' | 'email' | 'browser_assisted' | 'manual_handoff';

export type SubmissionPipelineStatus =
  | 'DISCOVERED'
  | 'QUALIFIED'
  | 'PREPARING'
  | 'PENDING_APPROVAL'
  | 'READY_TO_SUBMIT'
  | 'SUBMITTING'
  | 'SUBMITTED'
  | 'FAILED'
  | 'MANUAL_HANDOFF'
  | 'BLOCKED'
  | 'REJECTED'
  | 'DUPLICATE';

export type ATSProviderName = 'greenhouse' | 'lever' | 'ashby';

export interface ScreeningQuestionAnswer {
  questionId: string;
  question: string;
  required: boolean;
  answer: string;
  fieldType?: 'text' | 'textarea' | 'select' | 'boolean' | 'file';
  options?: string[];
}

export interface ATSPublishedJobRequirement {
  provider: ATSProviderName;
  boardToken: string;
  externalJobId: string;
  title: string;
  location?: string | null;
  jobUrl: string;
  description: string;
  questions: Array<{
    id: string;
    label: string;
    required: boolean;
    fieldType: 'text' | 'textarea' | 'select' | 'boolean' | 'file';
    options?: string[];
  }>;
  publicListingOnly: boolean;
}

export interface ATSIntegrationConfig {
  id: UUID;
  userId: UUID;
  provider: ATSProviderName;
  boardToken: string;
  hasSubmissionCredentials: boolean;
  permissionGranted: boolean;
  authStatus: 'unconfigured' | 'authorized' | 'revoked' | 'expired';
  lastVerifiedAt?: string | null;
  updatedAt: string;
}

export interface EmailConnectionConfig {
  id: UUID;
  userId: UUID;
  provider: 'gmail';
  senderEmail?: string | null;
  oauthConnected: boolean;
  defaultCreateDraft: boolean;
  lastVerifiedAt?: string | null;
  updatedAt: string;
}

export interface PreparedApplication {
  id: UUID;
  userId: UUID;
  discoveredJobId: UUID;
  resumeId?: UUID | null;
  company: string;
  jobTitle: string;
  jobDescription: string;
  jobUrl: string;
  eligibilityScore: number;
  submissionMethod: SubmissionMode;
  policyDecision: PolicyDecision;
  pipelineStatus: SubmissionPipelineStatus;
  generatedCoverLetter: string;
  screeningAnswers: ScreeningQuestionAnswer[];
  missingFields: string[];
  atsProvider?: ATSProviderName | null;
  atsBoardToken?: string | null;
  atsJobId?: string | null;
  recipientEmail?: string | null;
  emailSubject?: string | null;
  emailDeliveryStatus: 'none' | 'draft_created' | 'sent' | 'failed';
  idempotencyKey: string;
  contentHash?: string | null;
  modelIdentifier?: string | null;
  generationMetadata?: Record<string, unknown>;
  approvedAt?: string | null;
  submittedAt?: string | null;
  failureReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PortalCapability =
  | 'session_detection'
  | 'permitted_discovery'
  | 'job_extraction'
  | 'native_form_prepare'
  | 'external_ats_detection'
  | 'questionnaire_prepare'
  | 'status_verification';

export interface PortalAgentStatusReport {
  portal: JobPlatform;
  capabilities: PortalCapability[];
  connectionStatus: 'connected' | 'disconnected' | 'session_expired' | 'needs_attention';
  lastSuccessfulSync?: string | null;
  currentOperation: string;
  policyRestrictions: string[];
  errorDetails?: string | null;
  manualInterventionRequired: boolean;
}

export interface QuotaReservation {
  id: UUID;
  userId: UUID;
  discoveredJobId: UUID;
  usageDate: string;
  timezone: string;
  status: 'reserved' | 'committed' | 'released' | 'uncertain';
  createdAt: string;
}

export interface SubmissionAuditRecord {
  id: UUID;
  userId: UUID;
  preparedApplicationId?: UUID | null;
  discoveredJobId?: UUID | null;
  policyDecision: PolicyDecision;
  submissionMethod: SubmissionMode;
  pipelineStatus: SubmissionPipelineStatus;
  actor: string;
  details: Record<string, unknown>;
  createdAt: string;
}
