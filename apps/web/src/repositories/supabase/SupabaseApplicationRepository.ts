import type {
  ApplicationEvent,
  ApplicationResponseRecord,
  ApplicationStatus,
  DailyApplicationUsage,
  DashboardKpis,
  IApplicationRepository,
  IDailyLimitRepository,
  JobApplication,
  QuotaReservation,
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

  public async reserveQuotaSlot(
    userId: UUID,
    discoveredJobId: UUID,
    timezone: string,
  ): Promise<{ reserved: boolean; reservation?: QuotaReservation; reason?: string }> {
    const { data, error } = await this.client.rpc('reserve_daily_quota_slot', {
      p_user_id: userId,
      p_discovered_job_id: discoveredJobId,
      p_timezone: timezone,
    });

    if (error) {
      if (error.code === '42883' || error.code === '42P01') {
        const usage = await this.getDailyUsage(userId, timezone);
        if (usage.submittedCount >= usage.dailyLimit) {
          return { reserved: false, reason: 'quota_exhausted' };
        }
        return {
          reserved: true,
          reservation: {
            id: `${userId}:${discoveredJobId}`,
            userId,
            discoveredJobId,
            usageDate: usage.usageDate,
            timezone,
            status: 'reserved',
            createdAt: new Date().toISOString(),
          },
        };
      }
      throw error;
    }

    if (!data?.reserved) {
      return { reserved: false, reason: data?.reason ?? 'quota_exhausted' };
    }

    return {
      reserved: true,
      reservation: {
        id: data.reservationId ?? `${userId}:${discoveredJobId}`,
        userId,
        discoveredJobId,
        usageDate: data.usageDate,
        timezone,
        status: 'reserved',
        createdAt: new Date().toISOString(),
      },
    };
  }

  public async releaseQuotaSlot(userId: UUID, discoveredJobId: UUID): Promise<void> {
    const { error } = await this.client
      .from('daily_quota_reservations')
      .update({ status: 'released' })
      .eq('user_id', userId)
      .eq('discovered_job_id', discoveredJobId);
    if (error && error.code !== '42P01') throw error;
  }

  public async markQuotaUncertain(userId: UUID, discoveredJobId: UUID): Promise<void> {
    const { error } = await this.client
      .from('daily_quota_reservations')
      .update({ status: 'uncertain' })
      .eq('user_id', userId)
      .eq('discovered_job_id', discoveredJobId);
    if (error && error.code !== '42P01') throw error;
  }

  public async listQuotaReservations(userId: UUID, timezone: string): Promise<QuotaReservation[]> {
    const usage = await this.getDailyUsage(userId, timezone);
    const { data, error } = await this.client
      .from('daily_quota_reservations')
      .select('*')
      .eq('user_id', userId)
      .eq('usage_date', usage.usageDate);
    if (error) {
      if (error.code === '42P01') return [];
      throw error;
    }
    return (data ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      discoveredJobId: r.discovered_job_id,
      usageDate: r.usage_date,
      timezone: r.timezone,
      status: r.status,
      createdAt: r.created_at,
    }));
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

  public async updateApplicationDetails(
    userId: UUID,
    applicationId: UUID,
    patch: { notes?: string | null; followUpDate?: string | null },
  ): Promise<JobApplication> {
    const payload: Record<string, unknown> = {};
    if (patch.notes !== undefined) payload.notes = patch.notes;
    if (patch.followUpDate !== undefined) payload.follow_up_date = patch.followUpDate;
    const { data, error } = await this.client
      .from('job_applications')
      .update(payload)
      .eq('id', applicationId)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) throw error;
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
    const [rpcRes, appsRes, jobsRes] = await Promise.all([
      this.client.rpc('get_dashboard_kpis', { p_user_id: userId, p_timezone: timezone }),
      this.client.from('job_applications').select('status').eq('user_id', userId),
      this.client.from('discovered_jobs').select('is_shortlisted').eq('user_id', userId).eq('is_shortlisted', true),
    ]);
    if (rpcRes.error) throw rpcRes.error;
    const apps = appsRes.data ?? [];
    const pending = apps.filter((a) => ['Discovered', 'Evaluated', 'Awaiting Approval', 'Applied'].includes(a.status)).length;
    const rejections = apps.filter((a) => a.status === 'Rejected').length;
    return {
      ...(rpcRes.data as DashboardKpis),
      jobsShortlisted: jobsRes.data?.length ?? 0,
      applicationsPending: pending,
      rejections,
    };
  }

  private mapApplication(row: Record<string, unknown>): JobApplication {
    return {
      id: row.id as string,
      userId: row.user_id as string,
      discoveredJobId: row.discovered_job_id as string,
      resumeId: (row.resume_id as string | null) ?? null,
      externalJobId: row.external_job_id as string,
      platform: (row.platform as JobApplication['platform']) ?? 'linkedin',
      jobTitle: row.job_title as string,
      company: row.company as string,
      location: (row.location as string | null) ?? null,
      employmentType: (row.employment_type as string | null) ?? null,
      matchScore: row.match_score !== null ? Number(row.match_score) : null,
      status: row.status as ApplicationStatus,
      linkedinUrl: row.linkedin_url as string,
      notes: (row.notes as string | null) ?? null,
      followUpDate: (row.follow_up_date as string | null) ?? null,
      appliedAt: (row.applied_at as string | null) ?? null,
      failureReason: (row.failure_reason as string | null) ?? null,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    };
  }
}
