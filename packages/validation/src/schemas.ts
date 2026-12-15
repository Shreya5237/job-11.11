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
  platform: z.enum(['linkedin', 'naukri', 'indeed', 'career_page', 'other']).default('linkedin'),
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
  applicationType: z.enum(['native', 'external_ats', 'email', 'browser_assisted', 'manual']).optional(),
  canonicalKey: z.string().trim().nullable().optional(),
  postedAt: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
});

export const workExperienceInputSchema = z.object({
  company: z.string().trim().min(1, 'Company name is required'),
  roleTitle: z.string().trim().min(1, 'Role title is required'),
  experienceType: z.enum(['Internship', 'Full-time', 'Part-time', 'Contract', 'Freelance']).default('Internship'),
  startDate: z.string().trim().optional().nullable(),
  endDate: z.string().trim().optional().nullable(),
  isCurrent: z.boolean().default(false),
  description: z.string().trim().max(2000).optional().nullable(),
});

export const projectInputSchema = z.object({
  title: z.string().trim().min(1, 'Project title is required'),
  description: z.string().trim().max(2000).optional().nullable(),
  technologies: z.array(z.string().trim().min(1)).default([]),
  url: z.string().trim().optional().nullable(),
});

export const certificationInputSchema = z.object({
  name: z.string().trim().min(1, 'Certification name is required'),
  issuer: z.string().trim().optional().nullable(),
  issueYear: z.coerce.number().int().min(1990).max(2035).optional().nullable(),
});

export const automationScheduleSchema = z.object({
  enabled: z.boolean(),
  cadence: z.enum(['daily', 'weekdays', 'manual']),
  runTimeLocal: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  timezone: z.string().min(1),
  locationFilters: z.array(z.string().trim()).default([]),
  minMatchScore: z.number().int().min(0).max(100),
  maxDailyLimit: z.number().int().min(1).max(20),
});

export const policyEvaluationInputSchema = z.object({
  platform: z.string().min(1),
  integrationType: z.enum(['ats_api', 'email', 'browser_extension', 'external_portal']),
  permissionStatus: z.enum(['granted', 'missing', 'denied']),
  authenticationStatus: z.enum(['authenticated', 'unauthenticated', 'expired']),
  submissionRestrictions: z.array(z.string()).default([]),
  requireUserConfirmation: z.boolean().default(true),
  captchaOrChallengeDetected: z.boolean().default(false),
  atsProvider: z.enum(['greenhouse', 'lever', 'ashby']).optional(),
  hasAtsCredentials: z.boolean().default(false),
  hasRecipientEmail: z.boolean().default(false),
  hasOAuthEmailSession: z.boolean().default(false),
  policyVersion: z.string().optional(),
});

export const screeningAnswerSchema = z.object({
  questionId: z.string().min(1),
  question: z.string().min(1),
  required: z.boolean(),
  answer: z.string(),
  fieldType: z.enum(['text', 'textarea', 'select', 'boolean', 'file']).optional(),
  options: z.array(z.string()).optional(),
});

export const preparedApplicationUpdateSchema = z.object({
  generatedCoverLetter: z.string().max(8000).optional(),
  screeningAnswers: z.array(screeningAnswerSchema).optional(),
  recipientEmail: z.string().email().nullable().optional(),
  emailSubject: z.string().max(300).nullable().optional(),
});

export const atsIntegrationSchema = z.object({
  provider: z.enum(['greenhouse', 'lever', 'ashby']),
  boardToken: z.string().trim().min(1, 'Board/site token is required'),
  hasSubmissionCredentials: z.boolean().default(false),
  permissionGranted: z.boolean().default(false),
  authStatus: z.enum(['unconfigured', 'authorized', 'revoked', 'expired']).default('unconfigured'),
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
    salaryCompatibility: z.number().min(0).max(100).default(0),
  })
  .refine(
    (w) =>
      Math.abs(
        w.technicalSkills +
        w.roleRelevance +
        w.experienceCompatibility +
        w.educationalEligibility +
        w.locationCompatibility +
        w.employmentPreference +
        (w.salaryCompatibility ?? 0) -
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
