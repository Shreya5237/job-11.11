import type {
  DiscoveredJob,
  IApplicationRepository,
  IJobRepository,
  JobPlatform,
  JobPlatformProvider,
  UUID,
} from '@jobs1111/shared-types';
import { discoveredJobInputSchema } from '@jobs1111/validation';
import {
  PlatformProviderRegistry,
  ValidationError,
  computeCanonicalJobKey,
  detectDuplicateJob,
  type DuplicateCheckResult,
} from '@jobs1111/shared-utils';

export type DiscoveredJobWithDuplicateInfo = DiscoveredJob & {
  duplicateCheck?: DuplicateCheckResult;
};

export class JobDiscoveryService {
  constructor(
    private readonly jobRepo: IJobRepository,
    private readonly applicationRepo: IApplicationRepository,
    private readonly platformSource: PlatformProviderRegistry | JobPlatformProvider,
  ) {}

  public async listJobs(userId: UUID) {
    return this.jobRepo.listDiscoveredJobs(userId);
  }

  public async setJobFlags(
    userId: UUID,
    jobId: UUID,
    flags: { isSaved?: boolean; isShortlisted?: boolean },
  ): Promise<void> {
    await this.jobRepo.updateJobFlags?.(userId, jobId, flags);
  }

  public async recordDiscoveredJob(
    userId: UUID,
    input: Omit<DiscoveredJob, 'id' | 'userId' | 'discoveredAt' | 'platform'> & { platform?: JobPlatform },
  ): Promise<DiscoveredJobWithDuplicateInfo> {
    const isRegistry = 'detectPlatformFromUrl' in this.platformSource;
    const platform: JobPlatform = isRegistry
      ? (input.platform ?? this.platformSource.detectPlatformFromUrl(input.jobUrl))
      : this.platformSource.platform;
    const provider = isRegistry
      ? this.platformSource.getProvider(platform)
      : this.platformSource;

    const normalizedUrl = provider.normalizeJobUrl(input.jobUrl);
    const extractedId = provider.extractExternalJobId(normalizedUrl) ?? input.externalJobId;
    const canonicalKey =
      input.canonicalKey ??
      computeCanonicalJobKey({
        company: input.company,
        title: input.title,
        location: input.location,
      });

    const validated = discoveredJobInputSchema.safeParse({
      ...input,
      platform,
      jobUrl: normalizedUrl,
      externalJobId: extractedId,
      canonicalKey,
    });

    if (!validated.success) {
      throw new ValidationError('Invalid job discovery payload', validated.error.flatten());
    }

    const existingJobs = await this.jobRepo.listDiscoveredJobs(userId);
    const duplicateCheck = detectDuplicateJob(
      {
        platform,
        externalJobId: validated.data.externalJobId,
        jobUrl: validated.data.jobUrl,
        title: validated.data.title,
        company: validated.data.company,
        location: validated.data.location ?? null,
        description: validated.data.description,
      },
      existingJobs,
    );

    const saved = await this.jobRepo.upsertDiscoveredJob({
      ...validated.data,
      userId,
    });

    await this.applicationRepo.recordEvent({
      userId,
      discoveredJobId: saved.id,
      eventType: 'job_discovered',
      title: `Discovered ${saved.title} at ${saved.company}`,
      description: `${platform.toUpperCase()} • ${saved.location ?? 'Location unspecified'}`,
      metadata: duplicateCheck.isDuplicate
        ? { duplicateOfJobId: duplicateCheck.matchedJobId, duplicateReason: duplicateCheck.reason }
        : undefined,
    });

    return {
      ...saved,
      duplicateCheck,
    };
  }
}
