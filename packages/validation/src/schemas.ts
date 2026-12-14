import { z } from 'zod';
import {
  APPLICATION_STATUSES,
  MATCH_CLASSIFICATIONS,
} from '@jobs1111/shared-types';

export const parsedResumeSchema = z.object({
  fullName: z.string().trim().min(1).nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
  phoneNumber: z.string().trim().nullable().optional(),
  college: z.string().trim().nullable().optional(),
  degree: z.string().trim().nullable().optional(),
  specialization: z.string().trim().nullable().optional(),
  graduationYear: z.coerce.number().int().min(1990).max(2035).nullable().optional(),
  cgpa: z.union([z.string(), z.number().transform(String)]).nullable().optional(),
  programmingLanguages: z.array(z.string().trim().min(1)).default([]),
  technicalSkills: z.array(z.string().trim().min(1)).default([]),
  frameworks: z.array(z.string().trim().min(1)).default([]),
  databases: z.array(z.string().trim().min(1)).default([]),
  tools: z.array(z.string().trim().min(1)).default([]),
  projects: z
    .array(
      z.object({
        title: z.string().trim().min(1),
        description: z.string().nullish().transform((v) => v ?? undefined),
        technologies: z.array(z.string()).nullish().transform((v) => v ?? undefined),
      }),
    )
    .default([]),
  internships: z
    .array(
      z.object({
        company: z.string().trim().min(1),
        role: z.string().trim().min(1),
        duration: z.string().nullish().transform((v) => v ?? undefined),
        description: z.string().nullish().transform((v) => v ?? undefined),
      }),
    )
    .default([]),
  workExperience: z
    .array(
      z.object({
        company: z.string().trim().min(1),
        role: z.string().trim().min(1),
        duration: z.string().nullish().transform((v) => v ?? undefined),
        description: z.string().nullish().transform((v) => v ?? undefined),
      }),
    )
    .default([]),
  certifications: z.array(z.string().trim().min(1)).default([]),
  achievements: z.array(z.string().trim().min(1)).default([]),
  rawSummary: z.string().nullable().optional(),
});

export const educationInputSchema = z.object({
  college: z.string().trim().min(2, 'College or university name is required'),
  degree: z.string().trim().min(1, 'Degree is required'),
  specialization: z.string().trim().optional().nullable(),
  graduationYear: z.number().int().min(1995).max(2035).optional().nullable(),
  academicStatus: z.string().trim().optional().nullable(),
  cgpaOrPercentage: z.string().trim().optional().nullable(),
});

export const jobPreferencesSchema = z.object({
  roles: z.array(z.string().trim().min(1)).min(1, 'Select at least one job role'),
  customRoles: z.array(z.string().trim().min(1)).default([]),
  employmentTypes: z.array(z.string().trim().min(1)).min(1, 'Select at least one employment type'),
  experienceLevel: z.string().trim().min(1, 'Select experience level'),
  locations: z.array(z.string().trim().min(1)).min(1, 'Select at least one preferred location'),
  workPreferences: z.array(z.string().trim().min(1)).default([]),
  fullTimeSalaryRange: z.string().trim().optional().nullable(),
  internshipStipendRange: z.string().trim().optional().nullable(),
  customSalaryExpectation: z.string().trim().optional().nullable(),
  preferredIndustries: z.array(z.string().trim()).default([]),
  preferredCompanySizes: z.array(z.string().trim()).default([]),
  requiredTechnologies: z.array(z.string().trim()).default([]),
  technologiesToLearn: z.array(z.string().trim()).default([]),
  excludedCompanies: z.array(z.string().trim()).default([]),
  excludedJobTypes: z.array(z.string().trim()).default([]),
  otherPreferences: z.string().trim().optional().nullable(),
  minimumMatchScore: z.number().int().min(0).max(100).default(65),
});

export const discoveredJobInputSchema = z.object({
  platform: z.literal('linkedin').default('linkedin'),
  externalJobId: z.string().trim().min(1),
  jobUrl: z.string().url(),
  title: z.string().trim().min(1),
  company: z.string().trim().min(1),
  location: z.string().trim().nullable().optional(),
  employmentType: z.string().trim().nullable().optional(),
  workMode: z.string().trim().nullable().optional(),
  experienceRequirements: z.string().trim().nullable().optional(),
  salaryText: z.string().trim().nullable().optional(),
  description: z.string().trim().min(10),
  requiredQualifications: z.array(z.string()).default([]),
  requiredTechnicalSkills: z.array(z.string()).default([]),
  preferredSkills: z.array(z.string()).default([]),
  responsibilities: z.array(z.string()).default([]),
});

export const aiJobExtractionSchema = z.object({
  title: z.string().trim().min(1),
  company: z.string().trim().min(1),
  location: z.string().nullable().optional(),
  employmentType: z.string().nullable().optional(),
  experienceRequirements: z.string().nullable().optional(),
  requiredQualifications: z.array(z.string()).default([]),
  requiredTechnicalSkills: z.array(z.string()).default([]),
  preferredSkills: z.array(z.string()).default([]),
  responsibilities: z.array(z.string()).default([]),
  salaryInformation: z.string().nullable().optional(),
});

export const aiMatchEvaluationSchema = z.object({
  matchScore: z.number().min(0).max(100),
  classification: z.enum(MATCH_CLASSIFICATIONS),
  matchingSkills: z.array(z.string()).default([]),
  missingSkills: z.array(z.string()).default([]),
  experienceCompatibility: z.string().min(1),
  educationCompatibility: z.string().min(1),
  locationCompatibility: z.string().min(1),
  explanation: z.string().min(1),
  recommendation: z.string().min(1),
});

export const applicationStatusUpdateSchema = z.object({
  status: z.enum(APPLICATION_STATUSES),
  note: z.string().trim().max(2000).optional(),
});

export const manualResponseInputSchema = z.object({
  applicationId: z.string().uuid(),
  responseType: z.enum([
    'Recruiter Response',
    'Assessment Invitation',
    'Interview Invitation',
    'Rejection',
    'General Update',
  ]),
  source: z.enum(['verified_linkedin', 'user_entered']).default('user_entered'),
  notes: z.string().trim().max(4000).optional().nullable(),
  interviewDate: z.string().trim().optional().nullable(),
  interviewLinkOrLocation: z.string().trim().max(500).optional().nullable(),
  followUpDate: z.string().trim().optional().nullable(),
});

export const scoringWeightsSchema = z
  .object({
    technicalSkills: z.number().min(0).max(100),
    roleRelevance: z.number().min(0).max(100),
    experienceCompatibility: z.number().min(0).max(100),
    educationalEligibility: z.number().min(0).max(100),
    locationCompatibility: z.number().min(0).max(100),
    employmentPreference: z.number().min(0).max(100),
  })
  .refine(
    (w) =>
      Math.abs(
        w.technicalSkills +
          w.roleRelevance +
          w.experienceCompatibility +
          w.educationalEligibility +
          w.locationCompatibility +
          w.employmentPreference -
          100,
      ) < 0.01,
    { message: 'Scoring weights must sum to 100%' },
  );

export const extensionSyncPayloadSchema = z.object({
  extensionVersion: z.string().trim().min(1),
  linkedinSessionDetected: z.boolean(),
  discoveredJobs: z.array(discoveredJobInputSchema).default([]),
  confirmedSubmission: z
    .object({
      externalJobId: z.string().trim().min(1),
      jobUrl: z.string().url(),
      resumeId: z.string().uuid().optional().nullable(),
    })
    .optional(),
});
