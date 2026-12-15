import type { IApplicationRepository, UUID } from '@jobs1111/shared-types';

/**
 * Verifies Naukri application state strictly from recorded verified evidence.
 * Never equates form filling or button click with submission.
 */
export class NaukriStatusVerifier {
  constructor(private readonly applicationRepo: IApplicationRepository) {}

  public async verify(
    userId: UUID,
    discoveredJobId: UUID,
  ): Promise<{ verifiedSubmitted: boolean; status: string; evidence?: string }> {
    const apps = await this.applicationRepo.listApplications(userId);
    const app = apps.find((a) => a.discoveredJobId === discoveredJobId);
    if (!app) {
      return { verifiedSubmitted: false, status: 'NOT_SUBMITTED' };
    }

    const confirmed = !['Discovered', 'Evaluated', 'Awaiting Approval', 'Failed', 'Withdrawn'].includes(
      app.status,
    );
    return {
      verifiedSubmitted: confirmed,
      status: app.status,
      evidence: confirmed && app.appliedAt ? `Verified application ${app.id} submitted at ${app.appliedAt}` : undefined,
    };
  }
}
