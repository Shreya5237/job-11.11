import type { DiscoveredJob, JobApplicationType } from '@jobs1111/shared-types';

export interface NaukriExtractedJob {
  externalJobId: string;
  canonicalUrl: string;
  title: string;
  company: string;
  location: string | null;
  salaryText: string | null;
  experienceRequirements: string | null;
  applicationType: JobApplicationType;
  description: string;
  redirectTargetUrl?: string | null;
}

export interface NaukriRawInput {
  url: string;
  rawTitle?: string;
  rawCompany?: string;
  rawDescription?: string;
  rawLocation?: string | null;
  rawSalary?: string | null;
  rawExperience?: string | null;
  applyButtonText?: string | null;
  redirectTargetUrl?: string | null;
}

export interface NaukriPageDiagnostics {
  url: string;
  reason: string;
  captchaDetected: boolean;
  sessionExpired: boolean;
  unsupportedRedirect: boolean;
}

export type NaukriDiscoveryInput = Omit<DiscoveredJob, 'id' | 'userId' | 'discoveredAt' | 'platform'>;
