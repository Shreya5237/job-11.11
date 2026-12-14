import type {
  ApplicationEvent,
  ApplicationResponseRecord,
  ApplicationStatus,
  DailyApplicationUsage,
  DashboardKpis,
  IApplicationRepository,
  IDailyLimitRepository,
  JobApplication,
  SubmitApplicationInput,
  SubmitApplicationResult,
  UUID,
} from '@jobs1111/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';

export class SupabaseApplicationRepository implements IApplicationRepository, IDailyLimitRepository {
  constructor(private readonly client: SupabaseClient) {}

  public async listApplications(userId: UUID): Promise<JobApplication[]> {
    const { data, error } = await this.client
      .from('job_applications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data ?? []).map(this.mapApplication);
  }

  public async listEvents(userId: UUID, limit = 50): Promise<ApplicationEvent[]> {
    const { data, error } = await this.client
      .from('application_events')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;
    return (data ?? []).map((row) => {
      const details = (row.details ?? {}) as Record<string, unknown>;
      return {
        id: row.id,
        userId: row.user_id,
        applicationId: row.application_id,
        discoveredJobId: row.discovered_job_id ?? (details.discoveredJobId as string | undefined) ?? null,
        eventType: row.event_type,
        title: row.title ?? (details.title as string | undefined) ?? String(row.event_type),
        description: row.description ?? (details.description as string | undefined) ?? null,
        metadata: row.metadata ?? details,
        createdAt: row.created_at,
      };
    });
  }

  public async getDailyUsage(userId: UUID, timezone: string): Promise<DailyApplicationUsage> {
    const { data, error } = await this.client.rpc('get_daily_usage_status', {
      p_user_id: userId,
      p_timezone: timezone,
    });
    if (error) throw error;
    return {
      id: data.id ?? `${userId}:${data.usageDate}`,
      userId: data.userId,
      usageDate: data.usageDate,
      timezone: data.timezone,
      submittedCount: data.submittedCount,
      dailyLimit: data.dailyLimit,
      nextResetAt: data.nextResetAt,
    };
  }

  public async submitApplicationAtomic(input: SubmitApplicationInput): Promise<SubmitApplicationResult> {
    const { data, error } = await this.client.rpc('submit_job_application_atomic', {
      p_user_id: input.userId,
      p_discovered_job_id: input.discoveredJobId,
      p_resume_id: input.resumeId ?? null,
      p_timezone: input.timezone,
    });

    if (error) throw error;
    return {
      accepted: Boolean(data.accepted),
      reason: data.reason,
      application: data.application ? this.mapApplication(data.application) : undefined,
      usage: data.usage,
    };
  }

  public async updateApplicationStatus(
    userId: UUID,
    applicationId: UUID,
    status: ApplicationStatus,
    note?: string,
  ): Promise<JobApplication> {
    const { data, error } = await this.client
      .from('job_applications')
      .update({ status })
      .eq('id', applicationId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) throw error;

    await this.recordEvent({
      userId,
      applicationId,
      eventType: 'status_updated',
      title: `Status updated to ${status}`,
      description: note ?? null,
    });

    return this.mapApplication(data);
  }

  public async recordEvent(event: Omit<ApplicationEvent, 'id' | 'createdAt'>): Promise<ApplicationEvent> {
    const { data, error } = await this.client
      .from('application_events')
      .insert({
        user_id: event.userId,
        application_id: event.applicationId ?? null,
        event_type: event.eventType,
        actor: 'sambo',
        details: {
          title: event.title,
          description: event.description ?? null,
          discoveredJobId: event.discoveredJobId ?? null,
          ...(event.metadata ?? {}),
        },
      })
      .select()
      .single();

    if (error) {
      // Legacy schema may enforce NOT NULL / old FK on application_events.application_id
      // until migration 20261214000004_reconcile_legacy_columns.sql is applied.
      if (error.code === '23502' || error.code === '23503') {
        return {
          ...event,
          id: `pending-migration-${Date.now()}`,
          createdAt: new Date().toISOString(),
        };
      }
      throw error;
    }
    const details = (data.details ?? {}) as Record<string, unknown>;
    return {
      id: data.id,
      userId: data.user_id,
      applicationId: data.application_id,
      discoveredJobId: (details.discoveredJobId as string | undefined) ?? null,
      eventType: data.event_type,
      title: (details.title as string | undefined) ?? event.title,
      description: (details.description as string | undefined) ?? event.description ?? null,
      metadata: details,
      createdAt: data.created_at,
    };
  }

  public async listResponses(userId: UUID): Promise<ApplicationResponseRecord[]> {
    const { data, error } = await this.client
      .from('application_responses')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data ?? []).map((row) => ({
      id: row.id,
      userId: row.user_id,
      applicationId: row.application_id,
      responseType: row.response_type,
      source: row.source,
      notes: row.notes,
      interviewDate: row.interview_date,
      interviewLinkOrLocation: row.interview_link_or_location,
      followUpDate: row.follow_up_date,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  public async addResponse(
    response: Omit<ApplicationResponseRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<ApplicationResponseRecord> {
    const { data, error } = await this.client
      .from('application_responses')
      .insert({
        user_id: response.userId,
        application_id: response.applicationId,
        response_type: response.responseType,
        source: response.source,
        notes: response.notes ?? null,
        interview_date: response.interviewDate ?? null,
        interview_link_or_location: response.interviewLinkOrLocation ?? null,
        follow_up_date: response.followUpDate ?? null,
      })
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      userId: data.user_id,
      applicationId: data.application_id,
      responseType: data.response_type,
      source: data.source,
      notes: data.notes,
      interviewDate: data.interview_date,
      interviewLinkOrLocation: data.interview_link_or_location,
      followUpDate: data.follow_up_date,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  public async getDashboardKpis(userId: UUID, timezone: string): Promise<DashboardKpis> {
    const { data, error } = await this.client.rpc('get_dashboard_kpis', {
      p_user_id: userId,
      p_timezone: timezone,
    });
    if (error) throw error;
    return data as DashboardKpis;
  }

  private mapApplication(row: Record<string, unknown>): JobApplication {
    return {
      id: row.id as string,
      userId: row.user_id as string,
      discoveredJobId: row.discovered_job_id as string,
      resumeId: (row.resume_id as string | null) ?? null,
      externalJobId: row.external_job_id as string,
      jobTitle: row.job_title as string,
      company: row.company as string,
      location: (row.location as string | null) ?? null,
      employmentType: (row.employment_type as string | null) ?? null,
      matchScore: row.match_score !== null ? Number(row.match_score) : null,
      status: row.status as ApplicationStatus,
      linkedinUrl: row.linkedin_url as string,
      appliedAt: (row.applied_at as string | null) ?? null,
      failureReason: (row.failure_reason as string | null) ?? null,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    };
  }
}
