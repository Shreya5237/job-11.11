import type {
  DiscoveredJob,
  IApplicationRepository,
  IJobRepository,
  JobPlatformProvider,
  UUID,
} from '@jobs1111/shared-types';
import { discoveredJobInputSchema } from '@jobs1111/validation';
import { ValidationError } from '@jobs1111/shared-utils';

export class JobDiscoveryService {
  constructor(
    private readonly jobRepo: IJobRepository,
    private readonly applicationRepo: IApplicationRepository,
    private readonly platformProvider: JobPlatformProvider,
  ) {}

  public async listJobs(userId: UUID) {
    return this.jobRepo.listDiscoveredJobs(userId);
  }

  public async recordDiscoveredJob(
    userId: UUID,
    input: Omit<DiscoveredJob, 'id' | 'userId' | 'discoveredAt' | 'platform'>,
  ): Promise<DiscoveredJob> {
    const normalizedUrl = this.platformProvider.normalizeJobUrl(input.jobUrl);
    const extractedId = this.platformProvider.extractExternalJobId(normalizedUrl) ?? input.externalJobId;

    const validated = discoveredJobInputSchema.safeParse({
      ...input,
      platform: this.platformProvider.platform,
      jobUrl: normalizedUrl,
      externalJobId: extractedId,
    });

    if (!validated.success) {
      throw new ValidationError('Invalid job discovery payload', validated.error.flatten());
    }

    const saved = await this.jobRepo.upsertDiscoveredJob({
      ...validated.data,
      userId,
    });

    await this.applicationRepo.recordEvent({
      userId,
      discoveredJobId: saved.id,
      eventType: 'job_discovered',
      title: `Discovered ${saved.title} at ${saved.company}`,
      description: saved.location ?? 'LinkedIn Job Listing',
    });

    return saved;
  }
}
