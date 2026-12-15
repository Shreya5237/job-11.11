import type { DiscoveredJob, UUID } from '@jobs1111/shared-types';
import type { JobDiscoveryService } from '../../services/JobDiscoveryService.js';
import type { NaukriJobExtractor } from './NaukriJobExtractor.js';
import type { NaukriDiscoveryInput } from './types/naukriTypes.js';

export class NaukriJobDiscovery {
  constructor(
    private readonly discoveryService: JobDiscoveryService,
    private readonly extractor: NaukriJobExtractor,
  ) {}

  public async discoverAndRecord(userId: UUID, rawJobs: NaukriDiscoveryInput[]): Promise<DiscoveredJob[]> {
    const savedJobs: DiscoveredJob[] = [];
    for (const raw of rawJobs) {
      const normalizedId = raw.externalJobId || this.extractor.extractJobId(raw.jobUrl);
      const applicationType =
        raw.applicationType ?? this.extractor.detectApplicationType({ url: raw.jobUrl });

      const saved = await this.discoveryService.recordDiscoveredJob(userId, {
        ...raw,
        externalJobId: normalizedId,
        applicationType,
        platform: 'naukri',
      });
      savedJobs.push(saved);
    }
    return savedJobs;
  }
}
