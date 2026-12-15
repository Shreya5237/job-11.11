import type { DiscoveredJob } from '@jobs1111/shared-types';

const COMPANY_SUFFIXES = /\b(pvt|private|ltd|limited|inc|incorporated|llc|llp|corp|corporation|technologies|technology|tech|solutions|services|india)\b/g;

export function normalizeCompanyName(company: string): string {
  return company
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(COMPANY_SUFFIXES, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeJobTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\bsde\b/g, 'software development engineer')
    .replace(/\b(jr|junior)\b/g, 'junior')
    .replace(/\b(sr|senior)\b/g, 'senior')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeLocation(location?: string | null): string {
  if (!location) return 'unspecified';
  return location
    .toLowerCase()
    .replace(/\bbengaluru\b/g, 'bangalore')
    .replace(/\bgurugram\b/g, 'gurgaon')
    .replace(/,.*$/, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'unspecified';
}

export function canonicalizeJobUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.hash = '';
    const keepParams = new URLSearchParams();
    for (const [k, v] of u.searchParams.entries()) {
      if (!/^utm_|^trk|^refId|^trackingId|^currentJobId|^eBP/i.test(k)) {
        keepParams.set(k, v);
      }
    }
    const qs = keepParams.toString();
    return `${u.origin.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${qs ? `?${qs}` : ''}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export function computeCanonicalJobKey(job: {
  company: string;
  title: string;
  location?: string | null;
}): string {
  return `${normalizeCompanyName(job.company)}::${normalizeJobTitle(job.title)}::${normalizeLocation(job.location)}`;
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );
}

export function computeJaccardSimilarity(a: string, b: string): number {
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  reason: 'same_portal_external_id' | 'canonical_url' | 'cross_portal_exact_metadata' | 'high_similarity' | null;
  matchedJobId?: string;
  similarityScore: number;
}

/**
 * Cross-portal duplicate detector.
 * Combines external ID, canonical URL, normalized (company + title + location), and description similarity.
 * Never merges distinct vacancies merely because job titles are similar (company & location must also align).
 */
export function detectDuplicateJob(
  candidate: Pick<DiscoveredJob, 'platform' | 'externalJobId' | 'jobUrl' | 'title' | 'company' | 'location' | 'description'>,
  existingJobs: Array<
    Pick<DiscoveredJob, 'id' | 'platform' | 'externalJobId' | 'jobUrl' | 'title' | 'company' | 'location' | 'description' | 'canonicalKey'>
  >,
): DuplicateCheckResult {
  const candidateCanonicalUrl = canonicalizeJobUrl(candidate.jobUrl);
  const candidateKey = computeCanonicalJobKey(candidate);
  const candidateCompany = normalizeCompanyName(candidate.company);
  const candidateTitle = normalizeJobTitle(candidate.title);
  const candidateLocation = normalizeLocation(candidate.location);

  for (const existing of existingJobs) {
    if (existing.platform === candidate.platform && existing.externalJobId === candidate.externalJobId) {
      return {
        isDuplicate: true,
        reason: 'same_portal_external_id',
        matchedJobId: existing.id,
        similarityScore: 1,
      };
    }

    if (canonicalizeJobUrl(existing.jobUrl) === candidateCanonicalUrl) {
      return {
        isDuplicate: true,
        reason: 'canonical_url',
        matchedJobId: existing.id,
        similarityScore: 1,
      };
    }

    const existingKey = existing.canonicalKey || computeCanonicalJobKey(existing);
    if (existingKey === candidateKey) {
      const descSim = computeJaccardSimilarity(candidate.description, existing.description);
      if (descSim >= 0.45 || (candidate.description.length < 40 && existing.description.length < 40)) {
        return {
          isDuplicate: true,
          reason: 'cross_portal_exact_metadata',
          matchedJobId: existing.id,
          similarityScore: Math.max(0.85, Number(descSim.toFixed(2))),
        };
      }
    }

    const sameCompany = normalizeCompanyName(existing.company) === candidateCompany && candidateCompany.length > 1;
    const sameLocation =
      normalizeLocation(existing.location) === candidateLocation ||
      candidateLocation === 'unspecified' ||
      normalizeLocation(existing.location) === 'unspecified';

    if (sameCompany && sameLocation) {
      const titleSim = computeJaccardSimilarity(candidateTitle, normalizeJobTitle(existing.title));
      const descSim = computeJaccardSimilarity(candidate.description, existing.description);
      if (titleSim >= 0.7 && descSim >= 0.72) {
        return {
          isDuplicate: true,
          reason: 'high_similarity',
          matchedJobId: existing.id,
          similarityScore: Number(((titleSim + descSim) / 2).toFixed(2)),
        };
      }
    }
  }

  return {
    isDuplicate: false,
    reason: null,
    similarityScore: 0,
  };
}
