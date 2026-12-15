import type { JobApplicationType } from '@jobs1111/shared-types';
import { canonicalizeJobUrl } from '@jobs1111/shared-utils';
import type { NaukriExtractedJob, NaukriRawInput } from './types/naukriTypes.js';

/**
 * Extracts normalized job metadata & classifies Naukri application type
 * (native on-platform apply vs external ATS / company site redirect vs manual).
 */
export class NaukriJobExtractor {
  public extractJobId(url: string): string {
    try {
      const parsed = new URL(url);
      // Naukri job URLs commonly end with `-123456789012` or contain `?jobId=...`
      const paramId = parsed.searchParams.get('jobId') || parsed.searchParams.get('id');
      if (paramId) return paramId;
      const tailMatch = parsed.pathname.match(/-(\d{6,14})\/?$/);
      if (tailMatch?.[1]) return tailMatch[1];
      return canonicalizeJobUrl(url);
    } catch {
      return url.trim();
    }
  }

  public detectApplicationType(input: Pick<NaukriRawInput, 'url' | 'applyButtonText' | 'redirectTargetUrl'>): JobApplicationType {
    const btn = (input.applyButtonText ?? '').toLowerCase();
    const redirect = (input.redirectTargetUrl ?? '').toLowerCase();

    if (
      redirect.includes('greenhouse.io') ||
      redirect.includes('lever.co') ||
      redirect.includes('ashbyhq.com') ||
      btn.includes('company site') ||
      btn.includes('apply on company')
    ) {
      return 'external_ats';
    }

    if (btn.includes('apply') || input.url.toLowerCase().includes('naukri.com')) {
      return 'browser_assisted';
    }

    return 'manual';
  }

  public extract(input: NaukriRawInput): NaukriExtractedJob {
    const canonicalUrl = canonicalizeJobUrl(input.url);
    const externalJobId = this.extractJobId(input.url);
    const applicationType = this.detectApplicationType(input);

    return {
      externalJobId,
      canonicalUrl,
      title: input.rawTitle?.trim() || 'Naukri Technical Role',
      company: input.rawCompany?.trim() || 'Employer on Naukri',
      location: input.rawLocation?.trim() || null,
      salaryText: input.rawSalary?.trim() || null,
      experienceRequirements: input.rawExperience?.trim() || null,
      applicationType,
      description: (input.rawDescription ?? '').trim(),
      redirectTargetUrl: input.redirectTargetUrl ?? null,
    };
  }
}
