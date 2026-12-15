import type {
  ATSConnector,
  ATSProviderName,
  ATSPublishedJobRequirement,
} from '@jobs1111/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';

export type ATSDispatcherFn = (payload: {
  preparedApplicationId?: string;
  provider: ATSProviderName;
  boardToken: string;
  externalJobId: string;
  candidate: {
    fullName: string;
    email: string;
    phone?: string | null;
    resumeFileName: string;
    resumeText?: string | null;
  };
  coverLetter: string;
  answers: Array<{ questionId: string; answer: string }>;
  idempotencyKey: string;
}) => Promise<{ verifiedSubmitted: boolean; confirmationId?: string; failureReason?: string }>;

function createSupabaseAtsDispatcher(client: SupabaseClient | null): ATSDispatcherFn {
  return async (payload) => {
    if (!client) {
      return {
        verifiedSubmitted: false,
        failureReason:
          'Cloud Supabase Edge Function `ats-dispatch` is required for live server-side ATS API credentials.',
      };
    }

    const { data, error } = await client.functions.invoke('ats-dispatch', {
      body: payload,
    });

    if (error) {
      return { verifiedSubmitted: false, failureReason: error.message };
    }

    return {
      verifiedSubmitted: Boolean(data?.verifiedSubmitted),
      confirmationId: data?.confirmationId,
      failureReason: data?.failureReason,
    };
  };
}

/**
 * Mode A Connector 1: Greenhouse Job Board API (read) + Authorized Harvest/Board API (submit via server).
 */
export class GreenhouseConnector implements ATSConnector {
  public readonly provider = 'greenhouse' as const;
  constructor(private readonly dispatcher: ATSDispatcherFn) {}

  public async discoverPublishedJobs(boardToken: string): Promise<ATSPublishedJobRequirement[]> {
    const res = await fetch(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardToken)}/jobs?content=true`,
    );
    if (!res.ok) {
      throw new Error(`Greenhouse job discovery failed (HTTP ${res.status})`);
    }
    const json = (await res.json()) as {
      jobs?: Array<{
        id: number;
        title: string;
        absolute_url: string;
        location?: { name?: string };
        content?: string;
        questions?: Array<{
          label: string;
          required: boolean;
          fields?: Array<{ name: string; type: string; values?: Array<{ label: string }> }>;
        }>;
      }>;
    };

    return (json.jobs ?? []).map((j) => ({
      provider: 'greenhouse',
      boardToken,
      externalJobId: String(j.id),
      title: j.title,
      location: j.location?.name ?? null,
      jobUrl: j.absolute_url,
      description: (j.content ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      questions: (j.questions ?? []).map((q, idx) => ({
        id: q.fields?.[0]?.name || `q_${idx}`,
        label: q.label,
        required: Boolean(q.required),
        fieldType: q.fields?.[0]?.values?.length ? 'select' : 'text',
        options: q.fields?.[0]?.values?.map((v) => v.label),
      })),
      publicListingOnly: true,
    }));
  }

  public async submitApplication(input: Parameters<ATSConnector['submitApplication']>[0]) {
    return this.dispatcher({ provider: 'greenhouse', ...input });
  }
}

/**
 * Mode A Connector 2: Lever Postings API (read) + Authorized Server Submission.
 */
export class LeverConnector implements ATSConnector {
  public readonly provider = 'lever' as const;
  constructor(private readonly dispatcher: ATSDispatcherFn) {}

  public async discoverPublishedJobs(boardToken: string): Promise<ATSPublishedJobRequirement[]> {
    const res = await fetch(
      `https://api.lever.co/v0/postings/${encodeURIComponent(boardToken)}?mode=json`,
    );
    if (!res.ok) {
      throw new Error(`Lever job discovery failed (HTTP ${res.status})`);
    }
    const items = (await res.json()) as Array<{
      id: string;
      text: string;
      hostedUrl: string;
      categories?: { location?: string };
      descriptionPlain?: string;
    }>;

    return items.map((j) => ({
      provider: 'lever',
      boardToken,
      externalJobId: j.id,
      title: j.text,
      location: j.categories?.location ?? null,
      jobUrl: j.hostedUrl,
      description: (j.descriptionPlain ?? '').trim(),
      questions: [
        { id: 'name', label: 'Full Name', required: true, fieldType: 'text' },
        { id: 'email', label: 'Email', required: true, fieldType: 'text' },
        { id: 'resume', label: 'Resume PDF', required: true, fieldType: 'file' },
      ],
      publicListingOnly: true,
    }));
  }

  public async submitApplication(input: Parameters<ATSConnector['submitApplication']>[0]) {
    return this.dispatcher({ provider: 'lever', ...input });
  }
}

/**
 * Mode A Connector 3: Ashby Job Board API (read) + Authorized Server Submission.
 */
export class AshbyConnector implements ATSConnector {
  public readonly provider = 'ashby' as const;
  constructor(private readonly dispatcher: ATSDispatcherFn) {}

  public async discoverPublishedJobs(boardToken: string): Promise<ATSPublishedJobRequirement[]> {
    const res = await fetch(
      `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(boardToken)}?includeCompensation=true`,
    );
    if (!res.ok) {
      throw new Error(`Ashby job discovery failed (HTTP ${res.status})`);
    }
    const json = (await res.json()) as {
      jobs?: Array<{
        id: string;
        title: string;
        jobUrl: string;
        location?: string;
        descriptionPlain?: string;
      }>;
    };

    return (json.jobs ?? []).map((j) => ({
      provider: 'ashby',
      boardToken,
      externalJobId: j.id,
      title: j.title,
      location: j.location ?? null,
      jobUrl: j.jobUrl,
      description: (j.descriptionPlain ?? '').trim(),
      questions: [
        { id: '_systemfield_name', label: 'Full Name', required: true, fieldType: 'text' },
        { id: '_systemfield_email', label: 'Email', required: true, fieldType: 'text' },
      ],
      publicListingOnly: true,
    }));
  }

  public async submitApplication(input: Parameters<ATSConnector['submitApplication']>[0]) {
    return this.dispatcher({ provider: 'ashby', ...input });
  }
}

export class ATSConnectorRegistry {
  private readonly connectors: Record<ATSProviderName, ATSConnector>;

  constructor(client: SupabaseClient | null, customDispatcher?: ATSDispatcherFn) {
    const dispatcher = customDispatcher ?? createSupabaseAtsDispatcher(client);
    this.connectors = {
      greenhouse: new GreenhouseConnector(dispatcher),
      lever: new LeverConnector(dispatcher),
      ashby: new AshbyConnector(dispatcher),
    };
  }

  public getConnector(provider: ATSProviderName): ATSConnector {
    return this.connectors[provider];
  }

  public detectATSFromUrl(url: string): { provider: ATSProviderName; boardToken: string; jobId: string } | null {
    try {
      const parsed = new URL(url);
      if (parsed.hostname.includes('greenhouse.io')) {
        const parts = parsed.pathname.split('/').filter(Boolean);
        // e.g. /company/jobs/12345
        if (parts[0] && parts[2]) {
          return { provider: 'greenhouse', boardToken: parts[0], jobId: parts[2] };
        }
      }
      if (parsed.hostname.includes('lever.co')) {
        const parts = parsed.pathname.split('/').filter(Boolean);
        // e.g. /company/uuid
        if (parts[0] && parts[1]) {
          return { provider: 'lever', boardToken: parts[0], jobId: parts[1] };
        }
      }
      if (parsed.hostname.includes('ashbyhq.com')) {
        const parts = parsed.pathname.split('/').filter(Boolean);
        if (parts[0] && parts[1]) {
          return { provider: 'ashby', boardToken: parts[0], jobId: parts[1] };
        }
      }
      return null;
    } catch {
      return null;
    }
  }
}
