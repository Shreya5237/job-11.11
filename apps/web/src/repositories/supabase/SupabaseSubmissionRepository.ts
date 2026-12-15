import type {
  ATSIntegrationConfig,
  EmailConnectionConfig,
  ISubmissionRepository,
  PreparedApplication,
  SubmissionAuditRecord,
  UUID,
} from '@jobs1111/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';

export class SupabaseSubmissionRepository implements ISubmissionRepository {
  constructor(private readonly client: SupabaseClient) {}

  public async listPreparedApplications(userId: UUID): Promise<PreparedApplication[]> {
    const { data, error } = await this.client
      .from('prepared_applications')
      .select('*, discovered_jobs(title, company, description, job_url)')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });

    if (error) {
      if (error.code === '42P01') return [];
      throw error;
    }

    return (data ?? []).map((row) => this.mapPrepared(row));
  }

  public async getPreparedByJobId(userId: UUID, discoveredJobId: UUID): Promise<PreparedApplication | null> {
    const { data, error } = await this.client
      .from('prepared_applications')
      .select('*, discovered_jobs(title, company, description, job_url)')
      .eq('user_id', userId)
      .eq('discovered_job_id', discoveredJobId)
      .maybeSingle();

    if (error) {
      if (error.code === '42P01') return null;
      throw error;
    }
    return data ? this.mapPrepared(data) : null;
  }

  public async upsertPreparedApplication(
    input: Omit<PreparedApplication, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<PreparedApplication> {
    const { data, error } = await this.client
      .from('prepared_applications')
      .upsert(
        {
          user_id: input.userId,
          discovered_job_id: input.discoveredJobId,
          resume_id: input.resumeId ?? null,
          submission_method: input.submissionMethod,
          policy_decision: input.policyDecision,
          pipeline_status: input.pipelineStatus,
          eligibility_score: input.eligibilityScore,
          generated_cover_letter: input.generatedCoverLetter,
          screening_answers: input.screeningAnswers,
          missing_fields: input.missingFields,
          ats_provider: input.atsProvider ?? null,
          ats_board_token: input.atsBoardToken ?? null,
          ats_job_id: input.atsJobId ?? null,
          recipient_email: input.recipientEmail ?? null,
          email_subject: input.emailSubject ?? null,
          email_delivery_status: input.emailDeliveryStatus,
          idempotency_key: input.idempotencyKey,
          ...(input.contentHash !== undefined ? { content_hash: input.contentHash } : {}),
          ...(input.modelIdentifier !== undefined ? { model_identifier: input.modelIdentifier } : {}),
          ...(input.generationMetadata !== undefined ? { generation_metadata: input.generationMetadata } : {}),
          approved_at: input.approvedAt ?? null,
          submitted_at: input.submittedAt ?? null,
          failure_reason: input.failureReason ?? null,
        },
        { onConflict: 'user_id,discovered_job_id' },
      )
      .select('*, discovered_jobs(title, company, description, job_url)')
      .single();

    if (error) throw error;
    return this.mapPrepared(data);
  }

  public async updatePreparedApplication(
    userId: UUID,
    id: UUID,
    patch: Partial<PreparedApplication>,
  ): Promise<PreparedApplication> {
    const payload: Record<string, unknown> = {};
    if (patch.resumeId !== undefined) payload.resume_id = patch.resumeId;
    if (patch.submissionMethod !== undefined) payload.submission_method = patch.submissionMethod;
    if (patch.policyDecision !== undefined) payload.policy_decision = patch.policyDecision;
    if (patch.pipelineStatus !== undefined) payload.pipeline_status = patch.pipelineStatus;
    if (patch.generatedCoverLetter !== undefined) payload.generated_cover_letter = patch.generatedCoverLetter;
    if (patch.screeningAnswers !== undefined) payload.screening_answers = patch.screeningAnswers;
    if (patch.missingFields !== undefined) payload.missing_fields = patch.missingFields;
    if (patch.recipientEmail !== undefined) payload.recipient_email = patch.recipientEmail;
    if (patch.emailSubject !== undefined) payload.email_subject = patch.emailSubject;
    if (patch.emailDeliveryStatus !== undefined) payload.email_delivery_status = patch.emailDeliveryStatus;
    if (patch.contentHash !== undefined) payload.content_hash = patch.contentHash;
    if (patch.modelIdentifier !== undefined) payload.model_identifier = patch.modelIdentifier;
    if (patch.generationMetadata !== undefined) payload.generation_metadata = patch.generationMetadata;
    if (patch.approvedAt !== undefined) payload.approved_at = patch.approvedAt;
    if (patch.submittedAt !== undefined) payload.submitted_at = patch.submittedAt;
    if (patch.failureReason !== undefined) payload.failure_reason = patch.failureReason;

    const { data, error } = await this.client
      .from('prepared_applications')
      .update(payload)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*, discovered_jobs(title, company, description, job_url)')
      .single();

    if (error) throw error;
    return this.mapPrepared(data);
  }

  public async listATSIntegrations(userId: UUID): Promise<ATSIntegrationConfig[]> {
    const { data, error } = await this.client
      .from('ats_integrations')
      .select('*')
      .eq('user_id', userId);
    if (error) {
      if (error.code === '42P01') return [];
      throw error;
    }
    return (data ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      provider: r.provider,
      boardToken: r.board_token,
      hasSubmissionCredentials: Boolean(r.has_submission_credentials),
      permissionGranted: Boolean(r.permission_granted),
      authStatus: r.auth_status,
      lastVerifiedAt: r.last_verified_at,
      updatedAt: r.updated_at,
    }));
  }

  public async upsertATSIntegration(
    userId: UUID,
    config: Omit<ATSIntegrationConfig, 'id' | 'userId' | 'updatedAt'>,
  ): Promise<ATSIntegrationConfig> {
    const { data, error } = await this.client
      .from('ats_integrations')
      .upsert(
        {
          user_id: userId,
          provider: config.provider,
          board_token: config.boardToken,
          has_submission_credentials: config.hasSubmissionCredentials,
          permission_granted: config.permissionGranted,
          auth_status: config.authStatus,
          last_verified_at: config.lastVerifiedAt ?? null,
        },
        { onConflict: 'user_id,provider' },
      )
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      userId: data.user_id,
      provider: data.provider,
      boardToken: data.board_token,
      hasSubmissionCredentials: Boolean(data.has_submission_credentials),
      permissionGranted: Boolean(data.permission_granted),
      authStatus: data.auth_status,
      lastVerifiedAt: data.last_verified_at,
      updatedAt: data.updated_at,
    };
  }

  public async getEmailConnection(userId: UUID): Promise<EmailConnectionConfig | null> {
    const { data, error } = await this.client
      .from('oauth_email_connections')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      if (error.code === '42P01') return null;
      throw error;
    }
    if (!data) return null;
    return {
      id: data.id,
      userId: data.user_id,
      provider: data.provider,
      senderEmail: data.sender_email,
      oauthConnected: Boolean(data.oauth_connected),
      defaultCreateDraft: Boolean(data.default_create_draft),
      lastVerifiedAt: data.last_verified_at,
      updatedAt: data.updated_at,
    };
  }

  public async upsertEmailConnection(
    userId: UUID,
    config: Omit<EmailConnectionConfig, 'id' | 'userId' | 'updatedAt'>,
  ): Promise<EmailConnectionConfig> {
    const { data, error } = await this.client
      .from('oauth_email_connections')
      .upsert(
        {
          user_id: userId,
          provider: config.provider,
          sender_email: config.senderEmail ?? null,
          oauth_connected: config.oauthConnected,
          default_create_draft: config.defaultCreateDraft,
          last_verified_at: config.lastVerifiedAt ?? null,
        },
        { onConflict: 'user_id' },
      )
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      userId: data.user_id,
      provider: data.provider,
      senderEmail: data.sender_email,
      oauthConnected: Boolean(data.oauth_connected),
      defaultCreateDraft: Boolean(data.default_create_draft),
      lastVerifiedAt: data.last_verified_at,
      updatedAt: data.updated_at,
    };
  }

  public async recordSubmissionAudit(
    audit: Omit<SubmissionAuditRecord, 'id' | 'createdAt'>,
  ): Promise<SubmissionAuditRecord> {
    const { data, error } = await this.client
      .from('submission_audit_logs')
      .insert({
        user_id: audit.userId,
        prepared_application_id: audit.preparedApplicationId ?? null,
        discovered_job_id: audit.discoveredJobId ?? null,
        policy_decision: audit.policyDecision,
        submission_method: audit.submissionMethod,
        pipeline_status: audit.pipelineStatus,
        actor: audit.actor,
        details: audit.details,
      })
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      userId: data.user_id,
      preparedApplicationId: data.prepared_application_id,
      discoveredJobId: data.discovered_job_id,
      policyDecision: data.policy_decision,
      submissionMethod: data.submission_method,
      pipelineStatus: data.pipeline_status,
      actor: data.actor,
      details: data.details ?? {},
      createdAt: data.created_at,
    };
  }

  public async listSubmissionAudits(userId: UUID, limit = 30): Promise<SubmissionAuditRecord[]> {
    const { data, error } = await this.client
      .from('submission_audit_logs')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      if (error.code === '42P01') return [];
      throw error;
    }
    return (data ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      preparedApplicationId: r.prepared_application_id,
      discoveredJobId: r.discovered_job_id,
      policyDecision: r.policy_decision,
      submissionMethod: r.submission_method,
      pipelineStatus: r.pipeline_status,
      actor: r.actor,
      details: r.details ?? {},
      createdAt: r.created_at,
    }));
  }

  private mapPrepared(row: Record<string, unknown>): PreparedApplication {
    const job = (row.discovered_jobs ?? {}) as {
      title?: string;
      company?: string;
      description?: string;
      job_url?: string;
    };
    return {
      id: row.id as string,
      userId: row.user_id as string,
      discoveredJobId: row.discovered_job_id as string,
      resumeId: (row.resume_id as string | null) ?? null,
      company: job.company ?? 'Company',
      jobTitle: job.title ?? 'Role',
      jobDescription: job.description ?? '',
      jobUrl: job.job_url ?? '',
      eligibilityScore: Number(row.eligibility_score ?? 0),
      submissionMethod: row.submission_method as PreparedApplication['submissionMethod'],
      policyDecision: row.policy_decision as PreparedApplication['policyDecision'],
      pipelineStatus: row.pipeline_status as PreparedApplication['pipelineStatus'],
      generatedCoverLetter: (row.generated_cover_letter as string) ?? '',
      screeningAnswers: (row.screening_answers as PreparedApplication['screeningAnswers']) ?? [],
      missingFields: (row.missing_fields as string[]) ?? [],
      atsProvider: (row.ats_provider as PreparedApplication['atsProvider']) ?? null,
      atsBoardToken: (row.ats_board_token as string | null) ?? null,
      atsJobId: (row.ats_job_id as string | null) ?? null,
      recipientEmail: (row.recipient_email as string | null) ?? null,
      emailSubject: (row.email_subject as string | null) ?? null,
      emailDeliveryStatus: row.email_delivery_status as PreparedApplication['emailDeliveryStatus'],
      idempotencyKey: row.idempotency_key as string,
      contentHash: (row.content_hash as string | null) ?? null,
      modelIdentifier: (row.model_identifier as string | null) ?? null,
      generationMetadata: (row.generation_metadata as Record<string, unknown> | undefined) ?? {},
      approvedAt: (row.approved_at as string | null) ?? null,
      submittedAt: (row.submitted_at as string | null) ?? null,
      failureReason: (row.failure_reason as string | null) ?? null,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    };
  }
}
