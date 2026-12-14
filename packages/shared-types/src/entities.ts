import type { ApplicationStatus, MatchClassification, ScoringWeights } from './constants.js';

export type UUID = string;

export interface UserProfile {
  id: UUID;
  userId: UUID;
  fullName: string;
  email: string;
  phone?: string | null;
  headline?: string | null;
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

export type JobPlatform = 'linkedin';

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
  discoveredAt: string;
}

export interface JobMatchBreakdown {
  technicalSkillsScore: number;
  roleRelevanceScore: number;
  experienceCompatibilityScore: number;
  educationalEligibilityScore: number;
  locationCompatibilityScore: number;
  employmentPreferenceScore: number;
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
  jobTitle: string;
  company: string;
  location?: string | null;
  employmentType?: string | null;
  matchScore?: number | null;
  status: ApplicationStatus;
  linkedinUrl: string;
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
  | 'interview_scheduled';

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

export interface DashboardKpis {
  totalJobsDiscovered: number;
  jobsMatched: number;
  applicationsSubmitted: number;
  applicationsRemaining: number;
  responsesReceived: number;
  interviewsScheduled: number;
}
