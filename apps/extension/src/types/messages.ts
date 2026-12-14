import type { ExtensionConnectionState } from '@jobs1111/shared-types';

export interface ExtensionStoredState {
  connected: boolean;
  connectionStatus: ExtensionConnectionState;
  samboStatus: 'active' | 'paused';
  userToken: string | null;
  jobsDiscoveredToday: number;
  jobsEvaluatedToday: number;
  applicationsSubmittedToday: number;
  dailyLimit: number;
  lastSyncAt: string | null;
  webAppUrl: string;
}

export interface ExtractedLinkedInJob {
  externalJobId: string;
  jobUrl: string;
  title: string;
  company: string;
  location: string | null;
  employmentType: string | null;
  description: string;
}

export type ExtensionMessage =
  | { type: 'GET_STATE' }
  | { type: 'CONNECT_ACCOUNT'; token: string; webAppUrl?: string }
  | { type: 'DISCONNECT_ACCOUNT' }
  | { type: 'SET_SAMBO_STATUS'; status: 'active' | 'paused' }
  | { type: 'START_JOB_DISCOVERY' }
  | { type: 'LINKEDIN_JOB_EXTRACTED'; job: ExtractedLinkedInJob }
  | { type: 'CHECK_LINKEDIN_SESSION'; available: boolean };
