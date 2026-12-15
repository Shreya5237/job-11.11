import { describe, expect, it } from 'vitest';
import type { AIModelProvider, DiscoveredJob, ResumeRecord } from '@jobs1111/shared-types';
import { computeCanonicalJobKey, detectDuplicateJob } from '@jobs1111/shared-utils';
import {
  EligibilityChecker,
  ResumeTailor,
  ScreeningAnswerGenerator,
  SkillExtractor,
} from '../../apps/web/src/services/ai/SharedAIServices';
import { SubmissionPolicyEngine } from '../../apps/web/src/services/SubmissionPolicyEngine';
import { NaukriJobExtractor } from '../../apps/web/src/agents/naukri/NaukriJobExtractor';

describe('Cross-Portal Duplicate Detection, Shared AI Resilience & Policy Versioning', () => {
  const baseJob: DiscoveredJob = {
    id: 'job-li-1',
    userId: 'user-1',
    platform: 'linkedin',
    externalJobId: '3901122334',
    jobUrl: 'https://www.linkedin.com/jobs/view/3901122334/',
    title: 'Software Development Engineer (Backend)',
    company: 'Razorpay Pvt Ltd',
    location: 'Bengaluru, Karnataka',
    employmentType: 'Full-time',
    workMode: 'Hybrid',
    experienceRequirements: '0-1 Years',
    salaryText: '10-14 LPA',
    description:
      'Build scalable TypeScript and PostgreSQL microservices, REST APIs, and distributed payment pipelines.',
    requiredQualifications: ['B.Tech in Computer Science'],
    requiredTechnicalSkills: ['TypeScript', 'PostgreSQL', 'REST API'],
    preferredSkills: ['Docker'],
    responsibilities: ['Design backend services'],
    applicationType: 'browser_assisted',
    canonicalKey: null,
    postedAt: new Date().toISOString(),
    discoveredAt: new Date().toISOString(),
  };

  it('Scenario 3: detects cross-portal LinkedIn vs Naukri duplicate without merging distinct vacancies', () => {
    const naukriCopy = {
      platform: 'naukri' as const,
      externalJobId: '9988776655',
      jobUrl: 'https://www.naukri.com/job-listings-sde-backend-razorpay-9988776655',
      title: 'SDE (Backend)',
      company: 'Razorpay Technologies',
      location: 'Bangalore',
      description:
        'Build scalable TypeScript and PostgreSQL microservices, REST APIs, and distributed payment pipelines.',
    };

    const dupResult = detectDuplicateJob(naukriCopy, [baseJob]);
    expect(dupResult.isDuplicate).toBe(true);
    expect(dupResult.matchedJobId).toBe(baseJob.id);

    const distinctVacancy = {
      platform: 'naukri' as const,
      externalJobId: '5544332211',
      jobUrl: 'https://www.naukri.com/job-listings-sde-backend-stripe-5544332211',
      title: 'SDE (Backend)',
      company: 'Stripe',
      location: 'Bangalore',
      description: 'Similar backend title at a different employer.',
    };
    expect(detectDuplicateJob(distinctVacancy, [baseJob]).isDuplicate).toBe(false);
    expect(computeCanonicalJobKey({ company: 'Razorpay Pvt Ltd', title: 'SDE', location: 'Bengaluru' })).toContain(
      'razorpay',
    );
  });

  it('Scenario 5 & 6: tailors resume version & screening answers without mutating original resume', async () => {
    const mockAi: AIModelProvider = {
      modelId: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      async complete() {
        return {
          model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
          content: JSON.stringify({
            versionLabel: 'naukri-custom',
            highlightedSummary: 'CSE graduate specializing in TypeScript and PostgreSQL backend services.',
            prioritizedSkills: ['TypeScript', 'PostgreSQL'],
          }),
        };
      },
    };

    const originalResume: ResumeRecord = {
      id: 'res-1',
      userId: 'user-1',
      fileName: 'shreya_resume.pdf',
      fileType: 'PDF',
      storagePath: 'user-1/shreya_resume.pdf',
      fileSizeBytes: 12000,
      parsedData: {
        programmingLanguages: ['TypeScript', 'Java'],
        technicalSkills: ['REST API'],
        frameworks: ['React'],
        databases: ['PostgreSQL'],
        tools: ['Docker'],
        projects: [],
        internships: [],
        workExperience: [],
        certifications: [],
        achievements: [],
        degree: 'B.Tech',
        rawSummary: 'Original summary',
      },
      isPrimary: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const tailor = new ResumeTailor(mockAi);
    const tailored = await tailor.tailorForJob({ baseResume: originalResume, job: baseJob });
    expect(originalResume.parsedData.rawSummary).toBe('Original summary');
    expect(tailored.tailoredData.rawSummary).toContain('TypeScript');
    expect(tailored.modelIdentifier).toBe('nvidia/nemotron-3.5-lightning-30b-a3b');

    const qaGen = new ScreeningAnswerGenerator(mockAi);
    const qa = await qaGen.generate({
      profile: null,
      resume: originalResume,
      education: [],
      job: baseJob,
    });
    expect(qa.answers.length).toBeGreaterThanOrEqual(3);
    expect(qa.answers[0]?.questionId).toBe('notice_period');
  });

  it('Scenario 7: handles malformed AI JSON safely using deterministic fallback', async () => {
    const brokenAi: AIModelProvider = {
      modelId: 'nvidia/broken-test',
      async complete() {
        return {
          model: 'nvidia/broken-test',
          content: 'NOT VALID JSON <<<CORRUPTED>>>',
        };
      },
    };

    const extractor = new SkillExtractor(brokenAi);
    const res = await extractor.extract('Looking for TypeScript, PostgreSQL, and Docker developer.');
    expect(res.skills).toEqual(expect.arrayContaining(['TypeScript', 'PostgreSQL', 'Docker']));
    expect(res.modelIdentifier).toBe('deterministic-fallback');

    const checker = new EligibilityChecker();
    const elig = checker.evaluate({
      job: baseJob,
      preferences: {
        id: 'p1',
        userId: 'u1',
        roles: ['Software Engineer'],
        customRoles: [],
        employmentTypes: ['Full-time'],
        experienceLevel: 'Fresher',
        locations: ['Bangalore'],
        workPreferences: ['Hybrid'],
        preferredIndustries: [],
        preferredCompanySizes: [],
        requiredTechnologies: [],
        technologiesToLearn: [],
        excludedCompanies: ['Razorpay Pvt Ltd'],
        excludedJobTypes: [],
        minimumMatchScore: 65,
        updatedAt: '',
      },
      education: [],
      resume: null,
    });
    expect(elig.eligible).toBe(false);
    expect(elig.concerns.length).toBeGreaterThan(0);
  });

  it('defaults ambiguous/outdated policy version to MANUAL_HANDOFF_REQUIRED and classifies Naukri application type', () => {
    const engine = new SubmissionPolicyEngine();
    const outdated = engine.evaluate({
      platform: 'naukri',
      integrationType: 'browser_extension',
      permissionStatus: 'granted',
      authenticationStatus: 'authenticated',
      policyVersion: '2020.01.0',
    });
    expect(outdated.decision).toBe('MANUAL_HANDOFF_REQUIRED');

    const naukriExtractor = new NaukriJobExtractor();
    const extJob = naukriExtractor.extract({
      url: 'https://www.naukri.com/job-listings-sde-company-44556677',
      rawTitle: 'SDE 1',
      rawCompany: 'Acme',
      applyButtonText: 'Apply on company site',
      redirectTargetUrl: 'https://boards.greenhouse.io/acme/jobs/123',
      rawDescription: 'Build backend services.',
    });
    expect(extJob.externalJobId).toBe('44556677');
    expect(extJob.applicationType).toBe('external_ats');
  });
});
