import type { ExtensionConnectionState, JobApplicationType, JobPlatform, MatchClassification } from '@jobs1111/shared-types';

export interface EvaluatedJobSummary {
  discoveredJobId: string;
  externalJobId: string;
  platform: JobPlatform;
  title: string;
  company: string;
  location: string | null;
  jobUrl: string;
  matchScore: number;
  classification: MatchClassification;
  applied: boolean;
}

export interface ExtensionStoredState {
  connected: boolean;
  connectionStatus: ExtensionConnectionState;
  samboStatus: 'active' | 'paused';
  userToken: string | null;
  userId: string | null;
  jobsDiscoveredToday: number;
  jobsEvaluatedToday: number;
  applicationsSubmittedToday: number;
  dailyLimit: number;
  lastSyncAt: string | null;
  webAppUrl: string;
  recentMatches: EvaluatedJobSummary[];
}

export interface ExtractedLinkedInJob {
  platform?: JobPlatform;
  externalJobId: string;
  jobUrl: string;
  title: string;
  company: string;
  location: string | null;
  employmentType: string | null;
  salaryText?: string | null;
  experienceRequirements?: string | null;
  applicationType?: JobApplicationType;
  description: string;
}

export interface ProfileFillPayload {
  fullName: string;
  email: string;
  phone: string;
  college: string;
  degree: string;
  noticePeriodLabel: string;
  primaryResumeName: string | null;
}

export type ExtensionMessage =
  | { type: 'GET_STATE' }
  | { type: 'CONNECT_ACCOUNT'; token: string; webAppUrl?: string }
  | { type: 'DISCONNECT_ACCOUNT' }
  | { type: 'SET_SAMBO_STATUS'; status: 'active' | 'paused' }
  | { type: 'START_JOB_DISCOVERY' }
  | { type: 'FILL_EASY_APPLY_FORM'; jobId?: string }
  | { type: 'CONFIRM_RECORD_APPLICATION'; discoveredJobId: string }
  | { type: 'LINKEDIN_JOB_EXTRACTED'; job: ExtractedLinkedInJob }
  | { type: 'CHECK_LINKEDIN_SESSION'; available: boolean };
