import { describe, expect, it } from 'vitest';
import {
  computeJobFreshness,
  computeWeightedJobMatch,
  PlatformProviderRegistry,
} from '@jobs1111/shared-utils';

describe('Multi-Platform Providers, Freshness, and Salary Evaluation', () => {
  const registry = new PlatformProviderRegistry();

  it('detects and normalizes LinkedIn, Naukri, Indeed, and Career Pages', () => {
    expect(registry.detectPlatformFromUrl('https://www.linkedin.com/jobs/view/3987654321/?trk=abc')).toBe('linkedin');
    expect(registry.detectPlatformFromUrl('https://www.naukri.com/job-listings-sde-123456789')).toBe('naukri');
    expect(registry.detectPlatformFromUrl('https://in.indeed.com/viewjob?jk=abc123def')).toBe('indeed');
    expect(registry.detectPlatformFromUrl('https://careers.stripe.com/jobs/123')).toBe('career_page');

    expect(registry.getProvider('indeed').normalizeJobUrl('https://in.indeed.com/viewjob?jk=abc123def&from=serp')).toBe(
      'https://in.indeed.com/viewjob?jk=abc123def',
    );
    expect(registry.getProvider('naukri').extractExternalJobId('https://www.naukri.com/job-listings-sde-987654321')).toBe(
      '987654321',
    );
  });

  it('classifies job freshness accurately', () => {
    const now = new Date('2026-12-14T12:00:00Z');
    expect(computeJobFreshness('2026-12-14T08:00:00Z', null, now).label).toBe('Fresh');
    expect(computeJobFreshness('2026-12-10T08:00:00Z', null, now).label).toBe('Recent');
    expect(computeJobFreshness('2026-12-01T08:00:00Z', null, now).label).toBe('Aging');
    expect(computeJobFreshness('2026-11-01T08:00:00Z', null, now).label).toBe('Stale');
  });

  it('evaluates salary expectations against job salaryText', () => {
    const res = computeWeightedJobMatch({
      job: {
        title: 'Software Engineer',
        company: 'FinTech',
        location: 'Bangalore',
        employmentType: 'Full-time',
        workMode: 'Hybrid',
        experienceRequirements: '0-1 Years',
        salaryText: '6 LPA',
        requiredTechnicalSkills: ['TypeScript'],
        preferredSkills: [],
        requiredQualifications: ['B.Tech'],
        description: 'TypeScript engineer',
      },
      resume: {
        programmingLanguages: ['TypeScript'],
        technicalSkills: [],
        frameworks: [],
        databases: [],
        tools: [],
        projects: [],
        internships: [],
        workExperience: [],
        certifications: [],
        achievements: [],
        degree: 'B.Tech',
      },
      education: [],
      preferences: {
        roles: ['Software Engineer'],
        customRoles: [],
        employmentTypes: ['Full-time'],
        experienceLevel: 'Fresher',
        locations: ['Bangalore'],
        workPreferences: ['Hybrid'],
        excludedCompanies: [],
        fullTimeSalaryRange: '12–20 LPA',
      },
    });

    expect(res.explanation).toContain('below your target');
  });
});
