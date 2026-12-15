import type {
  AIModelProvider,
  DiscoveredJob,
  EducationRecord,
  JobMatchResult,
  ParsedResumeData,
  ResumeRecord,
  ScreeningQuestionAnswer,
  UserJobPreferences,
  UserProfile,
} from '@jobs1111/shared-types';
import { computeJobFreshness } from '@jobs1111/shared-utils';
import { z } from 'zod';

const extractedSkillsSchema = z.object({
  skills: z.array(z.string().trim().min(1)).default([]),
});

const tailoredResumeSchema = z.object({
  versionLabel: z.string().trim().min(1),
  highlightedSummary: z.string().trim().min(1),
  prioritizedSkills: z.array(z.string().trim().min(1)).default([]),
});

const screeningAnswerArraySchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        answer: z.string().min(1),
      }),
    )
    .default([]),
});

/**
 * Shared AI service for extracting technical skills from job descriptions or resumes.
 */
export class SkillExtractor {
  constructor(private readonly aiProvider: AIModelProvider) {}

  public async extract(text: string): Promise<{ skills: string[]; modelIdentifier: string }> {
    const knownCatalog = [
      'TypeScript',
      'JavaScript',
      'Java',
      'Python',
      'C++',
      'Go',
      'React',
      'Node.js',
      'Spring Boot',
      'Django',
      'PostgreSQL',
      'MySQL',
      'MongoDB',
      'Docker',
      'Kubernetes',
      'AWS',
      'REST API',
      'GraphQL',
      'Git',
    ];
    const lower = text.toLowerCase();
    const deterministic = knownCatalog.filter((skill) => lower.includes(skill.toLowerCase()));

    if (this.aiProvider.modelId === 'local-deterministic-v1') {
      return { skills: deterministic, modelIdentifier: this.aiProvider.modelId };
    }

    try {
      const res = await this.aiProvider.complete({
        systemPrompt:
          'Extract explicit technical skills present in the text. Output JSON: {"skills": string[]}. Never invent skills not mentioned.',
        userPrompt: text.slice(0, 2000),
        responseFormat: 'json',
        schemaName: 'extracted_skills',
        temperature: 0.1,
      });
      const parsed = extractedSkillsSchema.safeParse(JSON.parse(res.content));
      if (parsed.success && parsed.data.skills.length > 0) {
        const merged = Array.from(new Set([...deterministic, ...parsed.data.skills]));
        return { skills: merged, modelIdentifier: res.model };
      }
    } catch {
      // Fallback to deterministic extraction
    }

    return { skills: deterministic, modelIdentifier: 'deterministic-fallback' };
  }
}

/**
 * Creates a job-tailored resume version referencing the original resume without mutating it.
 * Never fabricates candidate skills, degrees, projects, or work history.
 */
export class ResumeTailor {
  constructor(private readonly aiProvider: AIModelProvider) {}

  public async tailorForJob(input: {
    baseResume: ResumeRecord;
    job: DiscoveredJob;
  }): Promise<{
    tailoredData: ParsedResumeData;
    versionIdentifier: string;
    modelIdentifier: string;
    generationMetadata: Record<string, unknown>;
  }> {
    const baseSkills = Array.from(
      new Set([
        ...input.baseResume.parsedData.programmingLanguages,
        ...input.baseResume.parsedData.technicalSkills,
        ...input.baseResume.parsedData.frameworks,
        ...input.baseResume.parsedData.databases,
        ...input.baseResume.parsedData.tools,
      ]),
    );
    const jobTerms = new Set(
      [...input.job.requiredTechnicalSkills, ...input.job.preferredSkills].map((s) => s.toLowerCase()),
    );
    const prioritized = [...baseSkills].sort((a, b) => {
      const aMatch = jobTerms.has(a.toLowerCase()) ? 0 : 1;
      const bMatch = jobTerms.has(b.toLowerCase()) ? 0 : 1;
      return aMatch - bMatch;
    });

    const versionIdentifier = `${input.job.platform}-${input.job.externalJobId.slice(0, 12)}-v1`;
    let summary =
      input.baseResume.parsedData.rawSummary ||
      `Candidate focused on ${input.job.title} with verified skills in ${prioritized.slice(0, 6).join(', ')}.`;
    let modelIdentifier = 'deterministic-fallback';

    if (this.aiProvider.modelId !== 'local-deterministic-v1') {
      try {
        const res = await this.aiProvider.complete({
          systemPrompt:
            'Tailor the summary using ONLY verified skills/facts provided. Never fabricate experience or degrees. Output JSON: {"versionLabel": string, "highlightedSummary": string, "prioritizedSkills": string[]}.',
          userPrompt: JSON.stringify({
            jobTitle: input.job.title,
            company: input.job.company,
            requiredSkills: input.job.requiredTechnicalSkills,
            verifiedSkills: baseSkills,
            degree: input.baseResume.parsedData.degree,
          }),
          responseFormat: 'json',
          schemaName: 'tailored_resume',
          temperature: 0.2,
        });
        const parsed = tailoredResumeSchema.safeParse(JSON.parse(res.content));
        if (parsed.success) {
          summary = parsed.data.highlightedSummary;
          modelIdentifier = res.model;
        }
      } catch {
        // Keep deterministic grounded summary
      }
    }

    const tailoredData: ParsedResumeData = {
      ...input.baseResume.parsedData,
      rawSummary: summary,
      technicalSkills: Array.from(
        new Set([...prioritized.filter((s) => baseSkills.includes(s)), ...input.baseResume.parsedData.technicalSkills]),
      ),
    };

    return {
      tailoredData,
      versionIdentifier,
      modelIdentifier,
      generationMetadata: {
        baseResumeId: input.baseResume.id,
        targetJobId: input.job.id,
        prioritizedSkillsCount: prioritized.length,
      },
    };
  }
}

/**
 * Generates grounded cover letters using NVIDIA Nemotron or deterministic fallback.
 */
export class CoverLetterGenerator {
  constructor(private readonly aiProvider: AIModelProvider) {}

  public async generate(input: {
    profile: UserProfile | null;
    resume: ResumeRecord | null;
    education: EducationRecord[];
    job: DiscoveredJob;
  }): Promise<{ coverLetter: string; modelIdentifier: string; generationMetadata: Record<string, unknown> }> {
    const candidateSkills = [
      ...(input.resume?.parsedData.programmingLanguages ?? []),
      ...(input.resume?.parsedData.technicalSkills ?? []),
      ...(input.resume?.parsedData.frameworks ?? []),
    ].slice(0, 8);

    const fullName = input.profile?.fullName || 'Candidate';
    const degree = input.education[0]?.degree || input.resume?.parsedData.degree || '';
    const college = input.education[0]?.college || input.resume?.parsedData.college || '';

    const eduPart = degree ? ` with a background in ${degree}${college ? ` from ${college}` : ''}` : '';
    const skillsPart =
      candidateSkills.length > 0
        ? `My technical experience includes ${candidateSkills.join(', ')}.`
        : 'I am eager to contribute to your engineering team.';

    let coverLetter = [
      `Dear Hiring Team at ${input.job.company},`,
      '',
      `I am writing to express my interest in the ${input.job.title} position at ${input.job.company}${eduPart}. ${skillsPart}`,
      '',
      'Please find my attached resume for your review. Thank you for your time and consideration.',
      '',
      `Sincerely,\n${fullName}`,
    ].join('\n');

    let modelIdentifier = 'deterministic-fallback';

    if (this.aiProvider.modelId !== 'local-deterministic-v1') {
      try {
        const res = await this.aiProvider.complete({
          systemPrompt:
            'Write a concise 3-paragraph cover letter grounded strictly in the candidate facts provided. Never invent experience, companies, degrees, or skills.',
          userPrompt: JSON.stringify({
            candidateName: fullName,
            education: input.education[0]
              ? `${input.education[0].degree} at ${input.education[0].college}`
              : null,
            skills: candidateSkills,
            noticePeriod: input.profile?.noticePeriodLabel || 'Immediate',
            jobTitle: input.job.title,
            company: input.job.company,
            jobDescriptionSnippet: input.job.description.slice(0, 1200),
          }),
          temperature: 0.3,
        });
        if (res.content.trim().length > 40) {
          coverLetter = res.content.trim();
          modelIdentifier = res.model;
        }
      } catch {
        // Keep deterministic grounded cover letter
      }
    }

    return {
      coverLetter,
      modelIdentifier,
      generationMetadata: {
        portal: input.job.platform,
        groundedSkillsUsed: candidateSkills,
      },
    };
  }
}

/**
 * Generates editable screening question answers grounded in verified candidate profile & resume data.
 */
export class ScreeningAnswerGenerator {
  constructor(private readonly aiProvider: AIModelProvider) {}

  public async generate(input: {
    profile: UserProfile | null;
    resume: ResumeRecord | null;
    education: EducationRecord[];
    job: DiscoveredJob;
    customQuestions?: Array<{ questionId: string; question: string; required?: boolean; fieldType?: ScreeningQuestionAnswer['fieldType']; options?: string[] }>;
  }): Promise<{ answers: ScreeningQuestionAnswer[]; modelIdentifier: string }> {
    const baseAnswers: ScreeningQuestionAnswer[] = [
      {
        questionId: 'notice_period',
        question: 'What is your notice period / availability?',
        required: true,
        answer: input.profile?.noticePeriodLabel || 'Immediate',
        fieldType: 'text',
      },
      {
        questionId: 'education_summary',
        question: 'Highest educational qualification',
        required: true,
        answer: input.education[0]
          ? `${input.education[0].degree} (${input.education[0].college})`
          : input.resume?.parsedData.degree || '',
        fieldType: 'text',
      },
      {
        questionId: 'relocation',
        question: `Are you comfortable with the location (${input.job.location ?? 'Specified'})?`,
        required: false,
        answer: 'Yes',
        fieldType: 'boolean',
      },
    ];

    for (const q of input.customQuestions ?? []) {
      if (!baseAnswers.some((b) => b.questionId === q.questionId)) {
        baseAnswers.push({
          questionId: q.questionId,
          question: q.question,
          required: Boolean(q.required),
          answer: '',
          fieldType: q.fieldType ?? 'text',
          options: q.options,
        });
      }
    }

    if (this.aiProvider.modelId === 'local-deterministic-v1' || (input.customQuestions ?? []).length === 0) {
      return { answers: baseAnswers, modelIdentifier: 'deterministic-fallback' };
    }

    try {
      const res = await this.aiProvider.complete({
        systemPrompt:
          'Answer only using provided candidate facts. Output JSON: {"answers": [{"questionId": string, "answer": string}]}. If unknown, leave concise factual note without fabricating experience.',
        userPrompt: JSON.stringify({
          questions: baseAnswers.map((b) => ({ questionId: b.questionId, question: b.question })),
          profile: {
            noticePeriod: input.profile?.noticePeriodLabel,
            timezone: input.profile?.timezone,
            cgpaOrPercentage: input.education[0]?.cgpaOrPercentage ?? input.resume?.parsedData.cgpa,
          },
        }),
        responseFormat: 'json',
        schemaName: 'screening_answers',
        temperature: 0.1,
      });
      const parsed = screeningAnswerArraySchema.safeParse(JSON.parse(res.content));
      if (parsed.success) {
        const answerMap = new Map(parsed.data.answers.map((a) => [a.questionId, a.answer]));
        return {
          answers: baseAnswers.map((b) => ({
            ...b,
            answer: b.answer || answerMap.get(b.questionId) || '',
          })),
          modelIdentifier: res.model,
        };
      }
    } catch {
      // Keep deterministic answers
    }

    return { answers: baseAnswers, modelIdentifier: 'deterministic-fallback' };
  }
}

/**
 * Deterministic hard-eligibility checker run independently of fuzzy match score.
 */
export class EligibilityChecker {
  public evaluate(input: {
    job: DiscoveredJob;
    preferences: UserJobPreferences | null;
    education: EducationRecord[];
    resume: ResumeRecord | null;
  }): { eligible: boolean; concerns: string[] } {
    const concerns: string[] = [];

    if (input.job.expiresAt && new Date(input.job.expiresAt).getTime() < Date.now()) {
      concerns.push('Job posting appears to be expired.');
    }

    const excluded = (input.preferences?.excludedCompanies ?? []).map((c) => c.toLowerCase());
    if (excluded.some((c) => input.job.company.toLowerCase().includes(c))) {
      concerns.push(`Company "${input.job.company}" is in your excluded companies list.`);
    }

    const freshness = computeJobFreshness(input.job.postedAt, input.job.discoveredAt);
    if (freshness.label === 'Stale') {
      concerns.push(`Job posting is ${freshness.ageDays} days old and may already be closed.`);
    }

    const hasEdu = input.education.length > 0 || Boolean(input.resume?.parsedData.degree);
    if (!hasEdu && input.job.requiredQualifications.length > 0) {
      concerns.push('Educational qualifications on your profile should be verified against job requirements.');
    }

    return {
      eligible: concerns.length === 0,
      concerns,
    };
  }
}

/**
 * Generates clear, user-facing explanation of match score and eligibility.
 */
export class JobExplanationGenerator {
  constructor(private readonly aiProvider: AIModelProvider) {}

  public explain(input: {
    job: DiscoveredJob;
    match: JobMatchResult;
    eligibilityConcerns: string[];
  }): { summary: string; modelIdentifier: string } {
    const base = [
      `${input.job.title} at ${input.job.company} scored ${input.match.matchScore}/100 (${input.match.classification}).`,
      input.match.explanation,
      input.eligibilityConcerns.length > 0
        ? `Concerns: ${input.eligibilityConcerns.join(' ')}`
        : 'All deterministic eligibility checks passed.',
    ].join(' ');

    return {
      summary: base,
      modelIdentifier: this.aiProvider.modelId,
    };
  }
}
