import { describe, expect, it } from 'vitest';
import { computeWeightedJobMatch } from '@jobs1111/shared-utils';
import { jobPreferencesSchema, scoringWeightsSchema } from '@jobs1111/validation';

describe('Job Matching & Preference Validation', () => {
  const baseResume = {
    programmingLanguages: ['TypeScript', 'Java'],
    technicalSkills: ['REST API', 'Data Structures'],
    frameworks: ['React', 'Spring Boot'],
    databases: ['PostgreSQL'],
    tools: ['Git', 'Docker'],
    projects: [],
    internships: [],
    workExperience: [],
    certifications: [],
    achievements: [],
    degree: 'B.Tech',
  };

  const baseEducation = [
    {
      id: 'edu-1',
      userId: 'user-1',
      college: 'NIT',
      degree: 'B.Tech',
      specialization: 'CSE',
      graduationYear: 2026,
      createdAt: '',
      updatedAt: '',
    },
  ];

  const basePrefs = {
    roles: ['Software Engineer', 'Backend Developer'],
    customRoles: [],
    employmentTypes: ['Full-time'],
    experienceLevel: 'Fresher',
    locations: ['Bangalore', 'Remote'],
    workPreferences: ['Hybrid', 'Remote'],
    excludedCompanies: ['BlockedCorp'],
  };

  it('computes Strong Match (0-100) when skills, role, location, and type align', () => {
    const match = computeWeightedJobMatch({
      job: {
        title: 'Software Engineer',
        company: 'Stripe',
        location: 'Bangalore',
        employmentType: 'Full-time',
        workMode: 'Hybrid',
        experienceRequirements: '0-1 Years',
        requiredTechnicalSkills: ['TypeScript', 'React', 'PostgreSQL', 'Git'],
        preferredSkills: [],
        requiredQualifications: ['B.Tech in Computer Science'],
        description: 'Build backend and frontend systems.',
      },
      resume: baseResume,
      education: baseEducation,
      preferences: basePrefs,
    });

    expect(match.matchScore).toBeGreaterThanOrEqual(85);
    expect(match.classification).toBe('Strong Match');
    expect(match.matchingSkills).toEqual(['TypeScript', 'React', 'PostgreSQL', 'Git']);
    expect(match.missingSkills).toEqual([]);
  });

  it('flags excluded companies as Not Eligible', () => {
    const match = computeWeightedJobMatch({
      job: {
        title: 'Software Engineer',
        company: 'BlockedCorp',
        location: 'Bangalore',
        employmentType: 'Full-time',
        workMode: 'Hybrid',
        experienceRequirements: 'Fresher',
        requiredTechnicalSkills: ['TypeScript'],
        preferredSkills: [],
        requiredQualifications: [],
        description: 'Software Engineer role.',
      },
      resume: baseResume,
      education: baseEducation,
      preferences: basePrefs,
    });

    expect(match.classification).toBe('Not Eligible');
    expect(match.matchScore).toBeLessThanOrEqual(20);
  });

  it('supports configurable scoring weights and rejects weights not summing to 100%', () => {
    expect(
      scoringWeightsSchema.safeParse({
        technicalSkills: 50,
        roleRelevance: 20,
        experienceCompatibility: 10,
        educationalEligibility: 10,
        locationCompatibility: 5,
        employmentPreference: 5,
      }).success,
    ).toBe(true);

    expect(
      scoringWeightsSchema.safeParse({
        technicalSkills: 50,
        roleRelevance: 50,
        experienceCompatibility: 10,
        educationalEligibility: 10,
        locationCompatibility: 10,
        employmentPreference: 10,
      }).success,
    ).toBe(false);
  });

  it('validates required user job preferences', () => {
    expect(
      jobPreferencesSchema.safeParse({
        roles: [],
        employmentTypes: ['Full-time'],
        experienceLevel: 'Fresher',
        locations: ['Chennai'],
      }).success,
    ).toBe(false);
  });
});
