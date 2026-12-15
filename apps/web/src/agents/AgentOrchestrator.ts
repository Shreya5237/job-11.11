import type {
  DiscoveredJob,
  JobMatchResult,
  JobPlatform,
  PortalAgent,
  PortalAgentStatusReport,
  PreparedApplication,
  UUID,
} from '@jobs1111/shared-types';

/**
 * Selects the appropriate PortalAgent (LinkedIn, Naukri, or future portals)
 * without duplicating discovery, matching, approval, or quota logic.
 */
export class AgentOrchestrator {
  private readonly agents = new Map<JobPlatform, PortalAgent>();

  constructor(agents: PortalAgent[]) {
    for (const agent of agents) {
      this.agents.set(agent.portal, agent);
    }
  }

  public getAgent(portal: JobPlatform): PortalAgent {
    const agent = this.agents.get(portal);
    if (!agent) {
      throw new Error(`No PortalAgent registered for portal: ${portal}`);
    }
    return agent;
  }

  public listSupportedPortals(): JobPlatform[] {
    return Array.from(this.agents.keys());
  }

  public async getAllPortalStatuses(userId: UUID): Promise<PortalAgentStatusReport[]> {
    return Promise.all(Array.from(this.agents.values()).map((a) => a.getConnectionStatus(userId)));
  }

  public async discoverJobs(input: {
    userId: UUID;
    portal: JobPlatform;
    rawJobs: Array<Omit<DiscoveredJob, 'id' | 'userId' | 'discoveredAt' | 'platform'>>;
  }): Promise<DiscoveredJob[]> {
    return this.getAgent(input.portal).discoverJobs({
      userId: input.userId,
      rawJobs: input.rawJobs,
    });
  }

  public async prepareApplication(input: {
    userId: UUID;
    job: DiscoveredJob;
    match?: JobMatchResult | null;
    recipientEmail?: string | null;
  }): Promise<PreparedApplication> {
    const agent = this.agents.get(input.job.platform) ?? this.getAgent('linkedin');
    return agent.prepareApplication({
      userId: input.userId,
      job: input.job,
      match: input.match,
      recipientEmail: input.recipientEmail,
    });
  }

  public async executePermittedAction(input: {
    userId: UUID;
    portal: JobPlatform;
    preparedId: UUID;
    timezone: string;
    browserSubmissionConfirmed?: boolean;
  }) {
    return this.getAgent(input.portal).executePermittedAction({
      userId: input.userId,
      preparedId: input.preparedId,
      timezone: input.timezone,
      browserSubmissionConfirmed: input.browserSubmissionConfirmed,
    });
  }

  public async verifyApplication(portal: JobPlatform, userId: UUID, discoveredJobId: UUID) {
    return this.getAgent(portal).verifyApplication(userId, discoveredJobId);
  }
}
