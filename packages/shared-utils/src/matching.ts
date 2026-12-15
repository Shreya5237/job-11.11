import {
  DEFAULT_MATCH_WEIGHTS,
  type DiscoveredJob,
  type EducationRecord,
  type JobMatchBreakdown,
  type JobMatchResult,
  type MatchClassification,
  type ParsedResumeData,
  type ScoringWeights,
  type UserJobPreferences,
} from '@jobs1111/shared-types';

function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9+#.]/g, '');
}

function collectCandidateSkills(resume: ParsedResumeData): Set<string> {
  const all = [
    ...resume.programmingLanguages,
    ...resume.technicalSkills,
    ...resume.frameworks,
    ...resume.databases,
    ...resume.tools,
  ];
  return new Set(all.map(normalizeToken).filter(Boolean));
}

function parseExperienceYears(text?: string | null): number {
  if (!text) return 0;
  const lower = text.toLowerCase();
  if (lower.includes('student') || lower.includes('fresher') || lower.includes('0–1') || lower.includes('0-1')) {
    return 0.5;
  }
  if (lower.includes('internship')) return 0.5;
  const match = lower.match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : 0;
}

export interface DeterministicMatchInput {
  job: Pick<
    DiscoveredJob,
    | 'title'
    | 'company'
    | 'location'
    | 'employmentType'
    | 'workMode'
    | 'experienceRequirements'
    | 'salaryText'
    | 'requiredTechnicalSkills'
    | 'preferredSkills'
    | 'requiredQualifications'
    | 'description'
  >;
  resume: ParsedResumeData;
  education: EducationRecord[];
  preferences: Pick<
    UserJobPreferences,
    | 'roles'
    | 'customRoles'
    | 'employmentTypes'
    | 'experienceLevel'
    | 'locations'
    | 'workPreferences'
    | 'excludedCompanies'
    | 'fullTimeSalaryRange'
    | 'internshipStipendRange'
  >;
  weights?: ScoringWeights;
}

export function computeJobFreshness(postedAt?: string | null, discoveredAt?: string | null, now = new Date()): {
  label: 'Fresh' | 'Recent' | 'Aging' | 'Stale';
  ageDays: number;
} {
  const ref = postedAt || discoveredAt;
  if (!ref) return { label: 'Recent', ageDays: 0 };
  const diffMs = Math.max(0, now.getTime() - new Date(ref).getTime());
  const ageDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (ageDays <= 2) return { label: 'Fresh', ageDays };
  if (ageDays <= 7) return { label: 'Recent', ageDays };
  if (ageDays <= 21) return { label: 'Aging', ageDays };
  return { label: 'Stale', ageDays };
}

function parseSalaryMinLpa(text?: string | null): number | null {
  if (!text) return null;
  const lpaMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:–|-|to)?\s*(?:\d+(?:\.\d+)?)?\s*LPA/i);
  if (lpaMatch?.[1]) return Number(lpaMatch[1]);
  const inrMatch = text.replace(/,/g, '').match(/₹\s*(\d{5,8})/);
  if (inrMatch?.[1]) return Number(inrMatch[1]) / 100000;
  return null;
}

export type ComputedJobMatch = Omit<JobMatchResult, 'id' | 'userId' | 'discoveredJobId' | 'evaluatedAt'>;

/**
 * Configurable weighted job matching engine (0–100).
 * Never fabricates qualifications; compares only declared candidate skills/education/preferences
 * against extracted job requirements.
 */
export function computeWeightedJobMatch(input: DeterministicMatchInput): ComputedJobMatch {
  const weights = input.weights ?? DEFAULT_MATCH_WEIGHTS;
  const candidateSkills = collectCandidateSkills(input.resume);

  const isExcludedCompany = input.preferences.excludedCompanies.some(
    (c) => c.trim().toLowerCase() === input.job.company.trim().toLowerCase(),
  );

  // 1. Technical Skills (default 35%)
  const requiredSkills = input.job.requiredTechnicalSkills.length > 0
    ? input.job.requiredTechnicalSkills
    : input.job.preferredSkills;

  const matchingSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const req of requiredSkills) {
    const norm = normalizeToken(req);
    if (!norm) continue;
    const matched =
      candidateSkills.has(norm) ||
      Array.from(candidateSkills).some((s) => s.includes(norm) || norm.includes(s));
    if (matched) {
      matchingSkills.push(req);
    } else {
      missingSkills.push(req);
    }
  }

  const skillRatio =
    requiredSkills.length > 0 ? matchingSkills.length / requiredSkills.length : 0.5;
  const technicalSkillsScore = Math.round(skillRatio * weights.technicalSkills);

  // 2. Role Relevance (default 20%)
  const allPreferredRoles = [...input.preferences.roles, ...input.preferences.customRoles].map((r) =>
    r.toLowerCase(),
  );
  const jobTitleLower = input.job.title.toLowerCase();
  const roleExactOrPartial = allPreferredRoles.some(
    (role) =>
      jobTitleLower.includes(role) ||
      role.includes(jobTitleLower) ||
      role
        .split(/\s+/)
        .filter((w) => w.length > 2)
        .some((w) => jobTitleLower.includes(w)),
  );
  const roleRelevanceScore = roleExactOrPartial
    ? weights.roleRelevance
    : Math.round(weights.roleRelevance * 0.25);

  // 3. Experience Compatibility (default 15%)
  const candidateYears = parseExperienceYears(input.preferences.experienceLevel);
  const requiredYears = parseExperienceYears(input.job.experienceRequirements);
  let experienceRatio = 1;
  let experienceCompatibility = 'Compatible with your experience level';

  if (requiredYears > candidateYears + 1.5) {
    experienceRatio = 0.2;
    experienceCompatibility = `Requires ${input.job.experienceRequirements ?? `${requiredYears}+ years`}; you selected ${input.preferences.experienceLevel}`;
  } else if (requiredYears > candidateYears) {
    experienceRatio = 0.7;
    experienceCompatibility = `Slightly above current level (${input.job.experienceRequirements ?? 'entry-level'})`;
  }
  const experienceCompatibilityScore = Math.round(experienceRatio * weights.experienceCompatibility);

  // 4. Educational Eligibility (default 10%)
  const hasEducation = input.education.length > 0 || Boolean(input.resume.degree);
  const degreeNames = [
    ...input.education.map((e) => e.degree.toLowerCase()),
    ...(input.resume.degree ? [input.resume.degree.toLowerCase()] : []),
  ];
  const reqQualText = input.job.requiredQualifications.join(' ').toLowerCase();
  let educationRatio = hasEducation ? 0.85 : 0.4;
  let educationCompatibility = hasEducation
    ? 'CSE/Technical degree recorded on profile'
    : 'Education details incomplete on profile';

  if (
    reqQualText &&
    (reqQualText.includes('b.tech') ||
      reqQualText.includes('b.e') ||
      reqQualText.includes('computer science') ||
      reqQualText.includes('bachelor'))
  ) {
    const matchesDegree = degreeNames.some((d) =>
      ['b.e', 'b.tech', 'm.tech', 'm.e', 'mca', 'bca', 'computer science'].some((k) => d.includes(k)),
    );
    educationRatio = matchesDegree ? 1 : 0.5;
    educationCompatibility = matchesDegree
      ? 'Meets CSE degree requirement'
      : 'Review degree eligibility in job description';
  }
  const educationalEligibilityScore = Math.round(educationRatio * weights.educationalEligibility);

  // 5. Location Compatibility (default 10%)
  const jobLocLower = (input.job.location ?? '').toLowerCase();
  const jobWorkModeLower = (input.job.workMode ?? '').toLowerCase();
  const prefLocsLower = input.preferences.locations.map((l) => l.toLowerCase());
  const prefModesLower = input.preferences.workPreferences.map((m) => m.toLowerCase());

  const locationMatches =
    prefLocsLower.includes('anywhere in india') ||
    prefLocsLower.some((loc) => jobLocLower.includes(loc)) ||
    (jobLocLower.includes('remote') &&
      (prefLocsLower.includes('remote') || prefModesLower.includes('remote'))) ||
    (jobWorkModeLower.includes('remote') && prefModesLower.includes('remote')) ||
    prefModesLower.includes('willing to relocate');

  const locationCompatibilityScore = locationMatches
    ? weights.locationCompatibility
    : Math.round(weights.locationCompatibility * 0.3);
  const locationCompatibility = locationMatches
    ? `Matches preferred location/work mode (${input.job.location ?? input.job.workMode ?? 'Specified'})`
    : `Location (${input.job.location ?? 'Unspecified'}) differs from your preferred cities`;

  // 6. Employment Preference (default 10%)
  const jobEmpLower = (input.job.employmentType ?? '').toLowerCase();
  const empMatches =
    !jobEmpLower ||
    input.preferences.employmentTypes.some((e) => {
      const el = e.toLowerCase();
      return jobEmpLower.includes(el) || el.includes(jobEmpLower);
    });
  const employmentPreferenceScore = empMatches
    ? weights.employmentPreference
    : Math.round(weights.employmentPreference * 0.25);

  // 7. Salary Compatibility (default 5% when configured)
  const salaryWeight = weights.salaryCompatibility ?? 0;
  const jobMinLpa = parseSalaryMinLpa(input.job.salaryText);
  const prefMinLpa = parseSalaryMinLpa(input.preferences.fullTimeSalaryRange);
  let salaryCompatibilityScore = Math.round(salaryWeight * 0.8);
  let salaryNote: string | null = null;

  if (jobMinLpa !== null && prefMinLpa !== null) {
    if (jobMinLpa >= prefMinLpa) {
      salaryCompatibilityScore = salaryWeight;
      salaryNote = `Compensation (${input.job.salaryText}) meets your expectation (${input.preferences.fullTimeSalaryRange}).`;
    } else {
      salaryCompatibilityScore = Math.round(salaryWeight * 0.2);
      salaryNote = `Compensation (${input.job.salaryText}) may be below your target (${input.preferences.fullTimeSalaryRange}).`;
    }
  }

  const breakdown: JobMatchBreakdown = {
    technicalSkillsScore,
    roleRelevanceScore,
    experienceCompatibilityScore,
    educationalEligibilityScore,
    locationCompatibilityScore,
    employmentPreferenceScore,
    salaryCompatibilityScore,
  };

  let totalScore = Math.min(
    100,
    Math.max(
      0,
      technicalSkillsScore +
        roleRelevanceScore +
        experienceCompatibilityScore +
        educationalEligibilityScore +
        locationCompatibilityScore +
        employmentPreferenceScore +
        salaryCompatibilityScore,
    ),
  );

  // Preserve backward compatibility when legacy 6-weight configs (salaryWeight === 0) are used
  if (salaryWeight === 0 && jobMinLpa !== null && prefMinLpa !== null && jobMinLpa < prefMinLpa) {
    totalScore = Math.max(0, totalScore - 5);
  }

  if (isExcludedCompany) {
    totalScore = Math.min(totalScore, 20);
  }

  let classification: MatchClassification;
  if (isExcludedCompany || requiredYears > candidateYears + 2) {
    classification = 'Not Eligible';
  } else if (totalScore >= 80) {
    classification = 'Strong Match';
  } else if (totalScore >= 60) {
    classification = 'Good Match';
  } else if (requiredSkills.length === 0) {
    classification = 'Needs Review';
  } else {
    classification = 'Low Match';
  }

  const recommendation =
    classification === 'Strong Match'
      ? 'Recommended for application — strong overlap with your skills and preferences.'
      : classification === 'Good Match'
        ? 'Good candidate fit — review any missing skills before applying.'
        : classification === 'Needs Review'
          ? 'Job description lacked explicit technical skill tags — review manually.'
          : classification === 'Not Eligible'
            ? isExcludedCompany
              ? 'Company is in your excluded companies list.'
              : 'Experience gap exceeds your configured range.'
            : 'Low overlap with your current profile skills; consider upskilling or skipping.';

  const explanationParts = [
    `Matched ${matchingSkills.length} of ${requiredSkills.length || 0} listed technical skills.`,
    experienceCompatibility + '.',
    locationCompatibility + '.',
  ];
  if (salaryNote) {
    explanationParts.push(salaryNote);
  }

  const explanation = explanationParts.join(' ');

  return {
    matchScore: totalScore,
    classification,
    matchingSkills,
    missingSkills,
    experienceCompatibility,
    educationCompatibility,
    locationCompatibility,
    explanation,
    recommendation,
    breakdown,
  };
}
