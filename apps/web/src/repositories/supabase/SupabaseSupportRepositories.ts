import {
  DAILY_APPLICATION_LIMIT,
  DEFAULT_MATCH_WEIGHTS,
  DEFAULT_TIMEZONE,
  type AgentMessage,
  type AgentSettings,
  type AppNotification,
  type AutomationRun,
  type AutomationSchedule,
  type ExtensionConnection,
  type IAgentRepository,
  type IExtensionRepository,
  type INotificationRepository,
  type IPortalConnectionRepository,
  type ISchedulerRepository,
  type JobPlatform,
  type NotificationPreferences,
  type PortalAgentStatusReport,
  type UUID,
} from '@jobs1111/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';

export class SupabaseAgentRepository implements IAgentRepository {
  constructor(private readonly client: SupabaseClient) {}

  public async getSettings(userId: UUID): Promise<AgentSettings> {
    const { data, error } = await this.client
      .from('agent_settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return {
        id: userId,
        userId,
        status: 'inactive',
        dailyLimit: DAILY_APPLICATION_LIMIT,
        requireApprovalBeforeSubmit: true,
        scoringWeights: DEFAULT_MATCH_WEIGHTS,
        modelIdentifier: 'nvidia/nemotron-3.5-lightning-30b-instruct',
        updatedAt: new Date().toISOString(),
      };
    }

    return {
      id: data.id,
      userId: data.user_id,
      status: data.status,
      dailyLimit: Math.min(data.daily_limit, DAILY_APPLICATION_LIMIT),
      requireApprovalBeforeSubmit: data.require_approval_before_submit,
      scoringWeights: data.scoring_weights ?? DEFAULT_MATCH_WEIGHTS,
      modelIdentifier: data.model_identifier,
      updatedAt: data.updated_at,
    };
  }

  public async updateSettings(userId: UUID, patch: Partial<AgentSettings>): Promise<AgentSettings> {
    const payload: Record<string, unknown> = { user_id: userId };
    if (patch.status !== undefined) payload.status = patch.status;
    if (patch.dailyLimit !== undefined) payload.daily_limit = Math.min(patch.dailyLimit, DAILY_APPLICATION_LIMIT);
    if (patch.requireApprovalBeforeSubmit !== undefined) {
      payload.require_approval_before_submit = patch.requireApprovalBeforeSubmit;
    }
    if (patch.scoringWeights !== undefined) payload.scoring_weights = patch.scoringWeights;
    if (patch.modelIdentifier !== undefined) payload.model_identifier = patch.modelIdentifier;

    const { data, error } = await this.client
      .from('agent_settings')
      .upsert(payload, { onConflict: 'user_id' })
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      userId: data.user_id,
      status: data.status,
      dailyLimit: data.daily_limit,
      requireApprovalBeforeSubmit: data.require_approval_before_submit,
      scoringWeights: data.scoring_weights,
      modelIdentifier: data.model_identifier,
      updatedAt: data.updated_at,
    };
  }

  public async listMessages(userId: UUID, limit = 100): Promise<AgentMessage[]> {
    const { data, error } = await this.client
      .from('agent_messages')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
      .limit(limit);

    if (error) throw error;
    return (data ?? []).map((row) => ({
      id: row.id,
      conversationId: row.conversation_id,
      userId: row.user_id,
      role: row.role,
      content: row.content,
      metadata: row.metadata,
      createdAt: row.created_at,
    }));
  }

  public async appendMessage(message: Omit<AgentMessage, 'id' | 'createdAt'>): Promise<AgentMessage> {
    const { data: conv } = await this.client
      .from('agent_conversations')
      .select('id')
      .eq('user_id', message.userId)
      .limit(1)
      .maybeSingle();

    let conversationId = conv?.id ?? message.conversationId;
    if (!conv) {
      const { data: createdConv, error: convErr } = await this.client
        .from('agent_conversations')
        .insert({ user_id: message.userId, title: 'Sambo Assistant', conversation_type: 'assistant' })
        .select('id')
        .single();
      if (convErr) throw convErr;
      conversationId = createdConv.id;
    }

    const { data, error } = await this.client
      .from('agent_messages')
      .insert({
        conversation_id: conversationId,
        user_id: message.userId,
        role: message.role,
        content: message.content,
        metadata: message.metadata ?? {},
      })
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      conversationId: data.conversation_id,
      userId: data.user_id,
      role: data.role,
      content: data.content,
      metadata: data.metadata,
      createdAt: data.created_at,
    };
  }
}

export class SupabaseNotificationRepository implements INotificationRepository {
  constructor(private readonly client: SupabaseClient) {}

  public async listNotifications(userId: UUID): Promise<AppNotification[]> {
    const { data, error } = await this.client
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      type: r.type,
      title: r.title,
      message: r.message,
      read: r.read,
      actionUrl: r.action_url,
      createdAt: r.created_at,
    }));
  }

  public async markAsRead(userId: UUID, notificationId: UUID): Promise<void> {
    const { error } = await this.client
      .from('notifications')
      .update({ read: true })
      .eq('id', notificationId)
      .eq('user_id', userId);
    if (error) throw error;
  }

  public async markAllAsRead(userId: UUID): Promise<void> {
    const { error } = await this.client
      .from('notifications')
      .update({ read: true })
      .eq('user_id', userId)
      .eq('read', false);
    if (error) throw error;
  }

  public async createNotification(
    input: Omit<AppNotification, 'id' | 'createdAt' | 'read'>,
  ): Promise<AppNotification> {
    const { data, error } = await this.client
      .from('notifications')
      .insert({
        user_id: input.userId,
        type: input.type,
        title: input.title,
        message: input.message,
        action_url: input.actionUrl ?? null,
      })
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      userId: data.user_id,
      type: data.type,
      title: data.title,
      message: data.message,
      read: data.read,
      actionUrl: data.action_url,
      createdAt: data.created_at,
    };
  }

  public async getPreferences(userId: UUID): Promise<NotificationPreferences> {
    const { data, error } = await this.client
      .from('notification_preferences')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return {
        userId,
        highMatchJob: true,
        applicationSubmitted: true,
        applicationFailed: true,
        dailyLimitReached: true,
        linkedinSessionUnavailable: true,
        extensionDisconnected: true,
        approvalRequired: true,
        verifiedResponse: true,
        interviewScheduled: true,
      };
    }

    return {
      userId: data.user_id,
      highMatchJob: data.high_match_job ?? data.notify_high_match ?? true,
      applicationSubmitted: data.application_submitted ?? data.notify_submitted ?? true,
      applicationFailed: data.application_failed ?? data.notify_failed ?? true,
      dailyLimitReached: data.daily_limit_reached ?? true,
      linkedinSessionUnavailable: data.linkedin_session_unavailable ?? data.notify_connection_expired ?? true,
      extensionDisconnected: data.extension_disconnected ?? data.notify_connection_expired ?? true,
      approvalRequired: data.approval_required ?? data.notify_approval_needed ?? true,
      verifiedResponse: data.verified_response ?? true,
      interviewScheduled: data.interview_scheduled ?? data.notify_interview ?? true,
      followUpReminder: data.follow_up_reminder ?? true,
      dailySummary: data.daily_summary ?? data.daily_report_enabled ?? true,
    };
  }

  public async updatePreferences(
    userId: UUID,
    patch: Partial<NotificationPreferences>,
  ): Promise<NotificationPreferences> {
    const { data, error } = await this.client
      .from('notification_preferences')
      .upsert(
        {
          user_id: userId,
          ...(patch.highMatchJob !== undefined ? { notify_high_match: patch.highMatchJob } : {}),
          ...(patch.applicationSubmitted !== undefined ? { notify_submitted: patch.applicationSubmitted } : {}),
          ...(patch.applicationFailed !== undefined ? { notify_failed: patch.applicationFailed } : {}),
          ...(patch.extensionDisconnected !== undefined ? { notify_connection_expired: patch.extensionDisconnected } : {}),
          ...(patch.approvalRequired !== undefined ? { notify_approval_needed: patch.approvalRequired } : {}),
          ...(patch.interviewScheduled !== undefined ? { notify_interview: patch.interviewScheduled } : {}),
          ...(patch.dailySummary !== undefined ? { daily_report_enabled: patch.dailySummary } : {}),
        },
        { onConflict: 'user_id' },
      )
      .select()
      .single();

    if (error) throw error;
    return {
      userId: data.user_id,
      highMatchJob: data.high_match_job ?? data.notify_high_match ?? true,
      applicationSubmitted: data.application_submitted ?? data.notify_submitted ?? true,
      applicationFailed: data.application_failed ?? data.notify_failed ?? true,
      dailyLimitReached: data.daily_limit_reached ?? true,
      linkedinSessionUnavailable: data.linkedin_session_unavailable ?? data.notify_connection_expired ?? true,
      extensionDisconnected: data.extension_disconnected ?? data.notify_connection_expired ?? true,
      approvalRequired: data.approval_required ?? data.notify_approval_needed ?? true,
      verifiedResponse: data.verified_response ?? true,
      interviewScheduled: data.interview_scheduled ?? data.notify_interview ?? true,
      followUpReminder: data.follow_up_reminder ?? true,
      dailySummary: data.daily_summary ?? data.daily_report_enabled ?? true,
    };
  }
}

export class SupabaseExtensionRepository implements IExtensionRepository {
  constructor(private readonly client: SupabaseClient) {}

  public async getConnection(userId: UUID): Promise<ExtensionConnection | null> {
    const { data, error } = await this.client
      .from('extension_connections')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;
    return {
      id: data.id,
      userId: data.user_id,
      extensionVersion: data.extension_version,
      connectionState: data.connection_state,
      linkedinSessionDetected: data.linkedin_session_detected,
      lastSyncAt: data.last_sync_at,
      updatedAt: data.updated_at,
    };
  }

  public async upsertConnection(
    connection: Omit<ExtensionConnection, 'id' | 'updatedAt'>,
  ): Promise<ExtensionConnection> {
    const { data, error } = await this.client
      .from('extension_connections')
      .upsert(
        {
          user_id: connection.userId,
          extension_version: connection.extensionVersion,
          connection_state: connection.connectionState,
          linkedin_session_detected: connection.linkedinSessionDetected,
          last_sync_at: connection.lastSyncAt ?? new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      )
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      userId: data.user_id,
      extensionVersion: data.extension_version,
      connectionState: data.connection_state,
      linkedinSessionDetected: data.linkedin_session_detected,
      lastSyncAt: data.last_sync_at,
      updatedAt: data.updated_at,
    };
  }
}

export class SupabaseSchedulerRepository implements ISchedulerRepository {
  constructor(private readonly client: SupabaseClient) {}

  public async getSchedule(userId: UUID): Promise<AutomationSchedule> {
    const { data, error } = await this.client
      .from('automation_schedules')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error && error.code !== '42P01') throw error;
    if (!data) {
      return {
        id: userId,
        userId,
        enabled: false,
        cadence: 'daily',
        runTimeLocal: '09:00',
        timezone: DEFAULT_TIMEZONE,
        locationFilters: [],
        minMatchScore: 70,
        maxDailyLimit: DAILY_APPLICATION_LIMIT,
        lastRunAt: null,
        nextRunAt: null,
        updatedAt: new Date().toISOString(),
      };
    }

    return {
      id: data.id,
      userId: data.user_id,
      enabled: Boolean(data.enabled),
      cadence: data.cadence,
      runTimeLocal: data.run_time_local,
      timezone: data.timezone,
      locationFilters: data.location_filters ?? [],
      minMatchScore: data.min_match_score,
      maxDailyLimit: Math.min(data.max_daily_limit, DAILY_APPLICATION_LIMIT),
      lastRunAt: data.last_run_at,
      nextRunAt: data.next_run_at,
      updatedAt: data.updated_at,
    };
  }

  public async upsertSchedule(userId: UUID, patch: Partial<AutomationSchedule>): Promise<AutomationSchedule> {
    const current = await this.getSchedule(userId);
    const payload = {
      user_id: userId,
      enabled: patch.enabled ?? current.enabled,
      cadence: patch.cadence ?? current.cadence,
      run_time_local: patch.runTimeLocal ?? current.runTimeLocal,
      timezone: patch.timezone ?? current.timezone,
      location_filters: patch.locationFilters ?? current.locationFilters,
      min_match_score: patch.minMatchScore ?? current.minMatchScore,
      max_daily_limit: Math.min(patch.maxDailyLimit ?? current.maxDailyLimit, DAILY_APPLICATION_LIMIT),
      last_run_at: patch.lastRunAt !== undefined ? patch.lastRunAt : current.lastRunAt,
      next_run_at: patch.nextRunAt !== undefined ? patch.nextRunAt : current.nextRunAt,
    };

    const { data, error } = await this.client
      .from('automation_schedules')
      .upsert(payload, { onConflict: 'user_id' })
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      userId: data.user_id,
      enabled: Boolean(data.enabled),
      cadence: data.cadence,
      runTimeLocal: data.run_time_local,
      timezone: data.timezone,
      locationFilters: data.location_filters ?? [],
      minMatchScore: data.min_match_score,
      maxDailyLimit: data.max_daily_limit,
      lastRunAt: data.last_run_at,
      nextRunAt: data.next_run_at,
      updatedAt: data.updated_at,
    };
  }

  public async listRuns(userId: UUID, limit = 20): Promise<AutomationRun[]> {
    const { data, error } = await this.client
      .from('automation_runs')
      .select('*')
      .eq('user_id', userId)
      .order('started_at', { ascending: false })
      .limit(limit);

    if (error) {
      if (error.code === '42P01') return [];
      throw error;
    }
    return (data ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      scheduleId: r.schedule_id,
      triggerType: r.trigger_type,
      status: r.status,
      jobsProcessed: r.jobs_processed,
      matchesFound: r.matches_found,
      summary: r.summary,
      errorMessage: r.error_message,
      startedAt: r.started_at,
      completedAt: r.completed_at,
    }));
  }

  public async recordRun(run: Omit<AutomationRun, 'id'>): Promise<AutomationRun> {
    const { data, error } = await this.client
      .from('automation_runs')
      .insert({
        user_id: run.userId,
        schedule_id: run.scheduleId ?? null,
        trigger_type: run.triggerType,
        status: run.status,
        jobs_processed: run.jobsProcessed,
        matches_found: run.matchesFound,
        summary: run.summary ?? null,
        error_message: run.errorMessage ?? null,
        started_at: run.startedAt,
        completed_at: run.completedAt ?? null,
      })
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      userId: data.user_id,
      scheduleId: data.schedule_id,
      triggerType: data.trigger_type,
      status: data.status,
      jobsProcessed: data.jobs_processed,
      matchesFound: data.matches_found,
      summary: data.summary,
      errorMessage: data.error_message,
      startedAt: data.started_at,
      completedAt: data.completed_at,
    };
  }
}

export class SupabasePortalConnectionRepository implements IPortalConnectionRepository {
  constructor(private readonly client: SupabaseClient) {}

  public async listPortalConnections(userId: UUID): Promise<PortalAgentStatusReport[]> {
    const { data, error } = await this.client
      .from('portal_connections')
      .select('*')
      .eq('user_id', userId);
    if (error) {
      if (error.code === '42P01') return [];
      throw error;
    }
    return (data ?? []).map(this.mapRow);
  }

  public async getPortalConnection(userId: UUID, portal: JobPlatform): Promise<PortalAgentStatusReport | null> {
    const { data, error } = await this.client
      .from('portal_connections')
      .select('*')
      .eq('user_id', userId)
      .eq('portal', portal)
      .maybeSingle();
    if (error) {
      if (error.code === '42P01') return null;
      throw error;
    }
    return data ? this.mapRow(data) : null;
  }

  public async upsertPortalConnection(
    userId: UUID,
    report: PortalAgentStatusReport,
  ): Promise<PortalAgentStatusReport> {
    const { data, error } = await this.client
      .from('portal_connections')
      .upsert(
        {
          user_id: userId,
          portal: report.portal,
          connection_status: report.connectionStatus,
          capabilities: report.capabilities,
          policy_restrictions: report.policyRestrictions,
          current_operation: report.currentOperation,
          manual_intervention_required: report.manualInterventionRequired,
          last_error: report.errorDetails ?? null,
          last_synced_at: report.lastSuccessfulSync ?? new Date().toISOString(),
        },
        { onConflict: 'user_id,portal' },
      )
      .select()
      .single();

    if (error) {
      if (error.code === '42P01') return report;
      throw error;
    }
    return this.mapRow(data);
  }

  private mapRow(row: Record<string, unknown>): PortalAgentStatusReport {
    return {
      portal: row.portal as JobPlatform,
      capabilities: (row.capabilities as PortalAgentStatusReport['capabilities']) ?? [],
      connectionStatus: row.connection_status as PortalAgentStatusReport['connectionStatus'],
      lastSuccessfulSync: (row.last_synced_at as string | null) ?? null,
      currentOperation: (row.current_operation as string | null) ?? 'Idle',
      policyRestrictions: (row.policy_restrictions as string[]) ?? [],
      errorDetails: (row.last_error as string | null) ?? null,
      manualInterventionRequired: Boolean(row.manual_intervention_required),
    };
  }
}
