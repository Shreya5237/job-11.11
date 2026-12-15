import type { DiscoveredJob, IJobRepository, JobMatchResult, UUID } from '@jobs1111/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';

export class SupabaseJobRepository implements IJobRepository {
  constructor(private readonly client: SupabaseClient) {}

  public async listDiscoveredJobs(userId: UUID): Promise<Array<DiscoveredJob & { match?: JobMatchResult | null }>> {
    const { data, error } = await this.client
      .from('discovered_jobs')
      .select('*, job_requirements(*), job_match_results(*)')
      .eq('user_id', userId)
      .order('discovered_at', { ascending: false });

    if (error) throw error;

    return (data ?? []).map((row) => {
      const req = Array.isArray(row.job_requirements) ? row.job_requirements[0] : row.job_requirements;
      const m = Array.isArray(row.job_match_results) ? row.job_match_results[0] : row.job_match_results;

      return {
        id: row.id,
        userId: row.user_id,
        platform: row.platform,
        externalJobId: row.external_job_id,
        jobUrl: row.job_url,
        title: row.title,
        company: row.company,
        location: row.location,
        employmentType: row.employment_type,
        workMode: row.work_mode,
        experienceRequirements: row.experience_requirements,
        salaryText: row.salary_text,
        description: row.description,
        requiredQualifications: req?.required_qualifications ?? [],
        requiredTechnicalSkills: req?.required_technical_skills ?? [],
        preferredSkills: req?.preferred_skills ?? [],
        responsibilities: req?.responsibilities ?? [],
        postedAt: row.posted_at ?? null,
        expiresAt: row.expires_at ?? null,
        applicationType: row.application_type ?? 'browser_assisted',
        canonicalKey: row.canonical_key ?? null,
        isSaved: Boolean(row.is_saved),
        isShortlisted: Boolean(row.is_shortlisted),
        discoveredAt: row.discovered_at,
        match: m
          ? {
              id: m.id,
              userId: m.user_id,
              discoveredJobId: m.discovered_job_id,
              matchScore: m.match_score,
              classification: m.classification,
              matchingSkills: m.matching_skills ?? [],
              missingSkills: m.missing_skills ?? [],
              experienceCompatibility: m.experience_compatibility,
              educationCompatibility: m.education_compatibility,
              locationCompatibility: m.location_compatibility,
              explanation: m.explanation,
              recommendation: m.recommendation,
              breakdown: m.breakdown,
              evaluatedAt: m.evaluated_at,
            }
          : null,
      };
    });
  }

  public async upsertDiscoveredJob(job: Omit<DiscoveredJob, 'id' | 'discoveredAt'>): Promise<DiscoveredJob> {
    const basePayload = {
      user_id: job.userId,
      platform: job.platform,
      external_job_id: job.externalJobId,
      job_url: job.jobUrl,
      title: job.title,
      company: job.company,
      location: job.location ?? null,
      employment_type: job.employmentType ?? null,
      work_mode: job.workMode ?? null,
      experience_requirements: job.experienceRequirements ?? null,
      salary_text: job.salaryText ?? null,
      description: job.description,
      ...(job.postedAt !== undefined ? { posted_at: job.postedAt } : {}),
    };

    const extendedPayload = {
      ...basePayload,
      ...(job.applicationType !== undefined ? { application_type: job.applicationType } : {}),
      ...(job.expiresAt !== undefined ? { expires_at: job.expiresAt } : {}),
      ...(job.canonicalKey !== undefined ? { canonical_key: job.canonicalKey } : {}),
    };

    let { data, error } = await this.client
      .from('discovered_jobs')
      .upsert(extendedPayload, { onConflict: 'user_id,platform,external_job_id' })
      .select()
      .single();

    if (error && (error.code === '42703' || error.message?.includes('column'))) {
      const retry = await this.client
        .from('discovered_jobs')
        .upsert(basePayload, { onConflict: 'user_id,platform,external_job_id' })
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) throw error;

    await this.client.from('job_requirements').upsert(
      {
        user_id: job.userId,
        discovered_job_id: data.id,
        required_qualifications: job.requiredQualifications,
        required_technical_skills: job.requiredTechnicalSkills,
        preferred_skills: job.preferredSkills,
        responsibilities: job.responsibilities,
      },
      { onConflict: 'discovered_job_id' },
    );

    return {
      ...job,
      id: data.id,
      isSaved: Boolean(data.is_saved),
      isShortlisted: Boolean(data.is_shortlisted),
      postedAt: data.posted_at ?? null,
      discoveredAt: data.discovered_at,
    };
  }

  public async updateJobFlags(
    userId: UUID,
    jobId: UUID,
    flags: { isSaved?: boolean; isShortlisted?: boolean },
  ): Promise<void> {
    const patch: Record<string, unknown> = {};
    if (flags.isSaved !== undefined) patch.is_saved = flags.isSaved;
    if (flags.isShortlisted !== undefined) patch.is_shortlisted = flags.isShortlisted;
    const { error } = await this.client
      .from('discovered_jobs')
      .update(patch)
      .eq('id', jobId)
      .eq('user_id', userId);
    if (error) throw error;
  }

  public async saveMatchResult(result: Omit<JobMatchResult, 'id' | 'evaluatedAt'>): Promise<JobMatchResult> {
    const { data, error } = await this.client
      .from('job_match_results')
      .upsert(
        {
          user_id: result.userId,
          discovered_job_id: result.discoveredJobId,
          match_score: result.matchScore,
          classification: result.classification,
          matching_skills: result.matchingSkills,
          missing_skills: result.missingSkills,
          experience_compatibility: result.experienceCompatibility,
          education_compatibility: result.educationCompatibility,
          location_compatibility: result.locationCompatibility,
          explanation: result.explanation,
          recommendation: result.recommendation,
          breakdown: result.breakdown,
        },
        { onConflict: 'discovered_job_id' },
      )
      .select()
      .single();

    if (error) throw error;
    return {
      ...result,
      id: data.id,
      evaluatedAt: data.evaluated_at,
    };
  }
}
