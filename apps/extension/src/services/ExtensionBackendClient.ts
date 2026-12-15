import {
  DAILY_APPLICATION_LIMIT,
  type JobPlatform,
  type ParsedResumeData,
  type UserJobPreferences,
} from '@jobs1111/shared-types';
import { computeWeightedJobMatch, PlatformProviderRegistry } from '@jobs1111/shared-utils';
import type {
  EvaluatedJobSummary,
  ExtensionStoredState,
  ExtractedLinkedInJob,
  ProfileFillPayload,
} from '../types/messages';

const platformRegistry = new PlatformProviderRegistry();

const DEFAULT_EXT_STATE: ExtensionStoredState = {
  connected: false,
  connectionStatus: 'Disconnected',
  samboStatus: 'active',
  userToken: null,
  userId: null,
  jobsDiscoveredToday: 0,
  jobsEvaluatedToday: 0,
  applicationsSubmittedToday: 0,
  dailyLimit: DAILY_APPLICATION_LIMIT,
  lastSyncAt: null,
  webAppUrl: import.meta.env.VITE_EXTENSION_WEB_APP_URL || 'http://localhost:5173',
  recentMatches: [],
};

/**
 * Secure backend client for Sambo Chrome Extension.
 * Never stores LinkedIn credentials, cookies, or NVIDIA API keys.
 * Uses user-authorized jobs$11:11 session JWT only, talking to Edge Functions
 * when deployed or directly to Supabase REST + RPC (protected by RLS).
 */
export class ExtensionBackendClient {
  private readonly supabaseUrl = (
    (import.meta.env.VITE_EXTENSION_SUPABASE_URL as string | undefined) || ''
  ).replace(/\/$/, '');
  private readonly supabaseAnonKey =
    (import.meta.env.VITE_EXTENSION_SUPABASE_ANON_KEY as string | undefined) || '';

  private hasSupabaseConfig(): boolean {
    return Boolean(
      this.supabaseUrl &&
        this.supabaseAnonKey &&
        !this.supabaseUrl.includes('your-project-ref') &&
        !this.supabaseAnonKey.includes('your-supabase-anon-key'),
    );
  }

  private authHeaders(token: string): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      apikey: this.supabaseAnonKey,
    };
  }

  public async getState(): Promise<ExtensionStoredState> {
    const res = await chrome.storage.local.get('samboState');
    return { ...DEFAULT_EXT_STATE, ...(res.samboState || {}) };
  }

  public async saveState(patch: Partial<ExtensionStoredState>): Promise<ExtensionStoredState> {
    const current = await this.getState();
    const next = { ...current, ...patch };
    await chrome.storage.local.set({ samboState: next });
    return next;
  }

  public async connectWithToken(token: string, webAppUrl?: string): Promise<ExtensionStoredState> {
    let userId: string | null = null;
    let submittedCount = 0;
    let dailyLimit: number = DAILY_APPLICATION_LIMIT;

    if (this.hasSupabaseConfig()) {
      const userRes = await fetch(`${this.supabaseUrl}/auth/v1/user`, {
        headers: this.authHeaders(token),
      });
      if (!userRes.ok) {
        throw new Error('Invalid or expired session token. Generate a fresh token in Settings.');
      }
      const userJson = (await userRes.json()) as { id?: string };
      if (!userJson.id) {
        throw new Error('Could not verify user identity from token.');
      }
      userId = userJson.id;

      // Sync extension connection state into Supabase
      await fetch(`${this.supabaseUrl}/rest/v1/extension_connections?on_conflict=user_id`, {
        method: 'POST',
        headers: {
          ...this.authHeaders(token),
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({
          user_id: userId,
          extension_version: '1.0.0',
          connection_state: 'Connected',
          linkedin_session_detected: false,
          last_sync_at: new Date().toISOString(),
        }),
      });

      const usageRes = await fetch(`${this.supabaseUrl}/rest/v1/rpc/get_daily_usage_status`, {
        method: 'POST',
        headers: this.authHeaders(token),
        body: JSON.stringify({ p_user_id: userId, p_timezone: 'Asia/Kolkata' }),
      });
      if (usageRes.ok) {
        const usage = (await usageRes.json()) as { submittedCount?: number; dailyLimit?: number };
        submittedCount = usage.submittedCount ?? 0;
        dailyLimit = usage.dailyLimit ?? DAILY_APPLICATION_LIMIT;
      }
    }

    return this.saveState({
      connected: true,
      userToken: token,
      userId,
      connectionStatus: 'Connected',
      applicationsSubmittedToday: submittedCount,
      dailyLimit,
      lastSyncAt: new Date().toISOString(),
      ...(webAppUrl ? { webAppUrl } : {}),
    });
  }

  public async disconnect(): Promise<ExtensionStoredState> {
    const state = await this.getState();
    if (this.hasSupabaseConfig() && state.userToken && state.userId) {
      await fetch(`${this.supabaseUrl}/rest/v1/extension_connections?on_conflict=user_id`, {
        method: 'POST',
        headers: {
          ...this.authHeaders(state.userToken),
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({
          user_id: state.userId,
          extension_version: '1.0.0',
          connection_state: 'Disconnected',
          linkedin_session_detected: false,
        }),
      }).catch(() => {});
    }
    return this.saveState({
      connected: false,
      userToken: null,
      userId: null,
      connectionStatus: 'Disconnected',
    });
  }

  public async getProfileForFormFill(): Promise<ProfileFillPayload | null> {
    const state = await this.getState();
    if (!this.hasSupabaseConfig() || !state.userToken || !state.userId) {
      return null;
    }

    const [profRes, eduRes, resumeRes] = await Promise.all([
      fetch(
        `${this.supabaseUrl}/rest/v1/user_profiles?user_id=eq.${state.userId}&select=full_name,email,phone,notice_period_label`,
        { headers: this.authHeaders(state.userToken) },
      ),
      fetch(
        `${this.supabaseUrl}/rest/v1/education?user_id=eq.${state.userId}&select=college,degree&order=created_at.desc&limit=1`,
        { headers: this.authHeaders(state.userToken) },
      ),
      fetch(
        `${this.supabaseUrl}/rest/v1/resumes?user_id=eq.${state.userId}&is_primary=eq.true&select=file_name&limit=1`,
        { headers: this.authHeaders(state.userToken) },
      ),
    ]);

    const profRows = profRes.ok
      ? ((await profRes.json()) as Array<{
          full_name?: string;
          email?: string;
          phone?: string;
          notice_period_label?: string;
        }>)
      : [];
    const eduRows = eduRes.ok ? ((await eduRes.json()) as Array<{ college?: string; degree?: string }>) : [];
    const resumeRows = resumeRes.ok ? ((await resumeRes.json()) as Array<{ file_name?: string }>) : [];
    const p = profRows[0] ?? {};
    const e = eduRows[0] ?? {};

    return {
      fullName: p.full_name ?? '',
      email: p.email ?? '',
      phone: p.phone ?? '',
      college: e.college ?? '',
      degree: e.degree ?? '',
      noticePeriodLabel: p.notice_period_label ?? 'Immediate',
      primaryResumeName: resumeRows[0]?.file_name ?? null,
    };
  }

  public async syncDiscoveredJobs(
    jobs: ExtractedLinkedInJob[],
    linkedinSessionDetected: boolean,
  ): Promise<{ state: ExtensionStoredState; evaluated: EvaluatedJobSummary[] }> {
    const state = await this.getState();
    if (!state.connected || !state.userToken) {
      throw new Error('Connect your jobs$11:11 extension token first.');
    }
    if (state.samboStatus === 'paused') {
      throw new Error('Sambo is currently paused. Click Resume Sambo to continue.');
    }
    if (jobs.length === 0) {
      return { state, evaluated: [] };
    }

    if (!this.hasSupabaseConfig() || !state.userId) {
      const next = await this.saveState({
        connectionStatus: linkedinSessionDetected ? 'LinkedIn Session Available' : 'Connected',
        jobsDiscoveredToday: state.jobsDiscoveredToday + jobs.length,
        lastSyncAt: new Date().toISOString(),
      });
      return { state: next, evaluated: [] };
    }

    // Fetch candidate resume + preferences + education for matching
    const [resumeRes, eduRes, prefRes, rolesRes, locsRes, empRes] = await Promise.all([
      fetch(
        `${this.supabaseUrl}/rest/v1/resumes?user_id=eq.${state.userId}&is_primary=eq.true&select=parsed_data&limit=1`,
        { headers: this.authHeaders(state.userToken) },
      ),
      fetch(
        `${this.supabaseUrl}/rest/v1/education?user_id=eq.${state.userId}&select=*`,
        { headers: this.authHeaders(state.userToken) },
      ),
      fetch(
        `${this.supabaseUrl}/rest/v1/user_preferences?user_id=eq.${state.userId}&select=*&limit=1`,
        { headers: this.authHeaders(state.userToken) },
      ),
      fetch(
        `${this.supabaseUrl}/rest/v1/preferred_roles?user_id=eq.${state.userId}&select=role_name,is_custom`,
        { headers: this.authHeaders(state.userToken) },
      ),
      fetch(
        `${this.supabaseUrl}/rest/v1/preferred_locations?user_id=eq.${state.userId}&select=location_name`,
        { headers: this.authHeaders(state.userToken) },
      ),
      fetch(
        `${this.supabaseUrl}/rest/v1/employment_preferences?user_id=eq.${state.userId}&select=employment_type`,
        { headers: this.authHeaders(state.userToken) },
      ),
    ]);

    if (resumeRes.status === 401) {
      await this.saveState({ connectionStatus: 'Needs Attention' });
      throw new Error('Session token expired. Generate a fresh token in Settings and reconnect.');
    }

    const resumes = resumeRes.ok ? ((await resumeRes.json()) as Array<{ parsed_data?: ParsedResumeData }>) : [];
    const education = eduRes.ok ? ((await eduRes.json()) as Array<Record<string, unknown>>) : [];
    const prefs = prefRes.ok ? ((await prefRes.json()) as Array<Record<string, unknown>>) : [];
    const roles = rolesRes.ok ? ((await rolesRes.json()) as Array<{ role_name: string; is_custom: boolean }>) : [];
    const locs = locsRes.ok ? ((await locsRes.json()) as Array<{ location_name: string }>) : [];
    const emps = empRes.ok ? ((await empRes.json()) as Array<{ employment_type: string }>) : [];

    const parsedResume: ParsedResumeData = {
      programmingLanguages: resumes[0]?.parsed_data?.programmingLanguages ?? [],
      technicalSkills: resumes[0]?.parsed_data?.technicalSkills ?? [],
      frameworks: resumes[0]?.parsed_data?.frameworks ?? [],
      databases: resumes[0]?.parsed_data?.databases ?? [],
      tools: resumes[0]?.parsed_data?.tools ?? [],
      projects: resumes[0]?.parsed_data?.projects ?? [],
      internships: resumes[0]?.parsed_data?.internships ?? [],
      workExperience: resumes[0]?.parsed_data?.workExperience ?? [],
      certifications: resumes[0]?.parsed_data?.certifications ?? [],
      achievements: resumes[0]?.parsed_data?.achievements ?? [],
      degree: resumes[0]?.parsed_data?.degree ?? null,
    };

    const prefObj: Pick<
      UserJobPreferences,
      'roles' | 'customRoles' | 'employmentTypes' | 'experienceLevel' | 'locations' | 'workPreferences' | 'excludedCompanies'
    > = {
      roles: roles.filter((r) => !r.is_custom).map((r) => r.role_name),
      customRoles: roles.filter((r) => r.is_custom).map((r) => r.role_name),
      employmentTypes: emps.map((e) => e.employment_type),
      experienceLevel: (prefs[0]?.experience_level as string) ?? 'Fresher',
      locations: locs.map((l) => l.location_name),
      workPreferences: (prefs[0]?.work_preferences as string[]) ?? [],
      excludedCompanies: (prefs[0]?.excluded_companies as string[]) ?? [],
    };

    const evaluated: EvaluatedJobSummary[] = [];

    for (const job of jobs.slice(0, 10)) {
      const platform: JobPlatform = job.platform ?? platformRegistry.detectPlatformFromUrl(job.jobUrl);
      const provider = platformRegistry.getProvider(platform);
      const normalizedUrl = provider.normalizeJobUrl(job.jobUrl);
      const externalId = provider.extractExternalJobId(normalizedUrl) || job.externalJobId;

      const upsertRes = await fetch(
        `${this.supabaseUrl}/rest/v1/discovered_jobs?on_conflict=user_id,platform,external_job_id`,
        {
          method: 'POST',
          headers: {
            ...this.authHeaders(state.userToken),
            Prefer: 'resolution=merge-duplicates,return=representation',
          },
          body: JSON.stringify({
            user_id: state.userId,
            platform,
            external_job_id: externalId,
            job_url: normalizedUrl,
            title: job.title,
            company: job.company,
            location: job.location,
            employment_type: job.employmentType,
            salary_text: job.salaryText ?? null,
            experience_requirements: job.experienceRequirements ?? null,
            description: job.description,
          }),
        },
      );

      if (!upsertRes.ok) continue;
      const insertedRows = (await upsertRes.json()) as Array<{ id: string }>;
      const discoveredJobId = insertedRows[0]?.id;
      if (!discoveredJobId) continue;

      const match = computeWeightedJobMatch({
        job: {
          title: job.title,
          company: job.company,
          location: job.location,
          employmentType: job.employmentType,
          workMode: job.location?.toLowerCase().includes('remote') ? 'Remote' : 'Hybrid',
          experienceRequirements: job.experienceRequirements ?? null,
          salaryText: job.salaryText ?? null,
          requiredTechnicalSkills: [],
          preferredSkills: [],
          requiredQualifications: [],
          description: job.description,
        },
        resume: parsedResume,
        education: education.map((e) => ({
          id: String(e.id ?? ''),
          userId: state.userId!,
          college: String(e.college ?? ''),
          degree: String(e.degree ?? ''),
          createdAt: '',
          updatedAt: '',
        })),
        preferences: prefObj,
      });

      await fetch(`${this.supabaseUrl}/rest/v1/job_match_results?on_conflict=discovered_job_id`, {
        method: 'POST',
        headers: {
          ...this.authHeaders(state.userToken),
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({
          user_id: state.userId,
          discovered_job_id: discoveredJobId,
          match_score: match.matchScore,
          classification: match.classification,
          matching_skills: match.matchingSkills,
          missing_skills: match.missingSkills,
          experience_compatibility: match.experienceCompatibility,
          education_compatibility: match.educationCompatibility,
          location_compatibility: match.locationCompatibility,
          explanation: match.explanation,
          recommendation: match.recommendation,
          breakdown: match.breakdown,
        }),
      });

      evaluated.push({
        discoveredJobId,
        externalJobId: externalId,
        platform,
        title: job.title,
        company: job.company,
        location: job.location,
        jobUrl: normalizedUrl,
        matchScore: match.matchScore,
        classification: match.classification,
        applied: false,
      });
    }

    await fetch(`${this.supabaseUrl}/rest/v1/extension_connections?on_conflict=user_id`, {
      method: 'POST',
      headers: {
        ...this.authHeaders(state.userToken),
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        user_id: state.userId,
        extension_version: '1.0.0',
        connection_state: linkedinSessionDetected ? 'LinkedIn Session Available' : 'Connected',
        linkedin_session_detected: linkedinSessionDetected,
        last_sync_at: new Date().toISOString(),
      }),
    });

    const usageRes = await fetch(`${this.supabaseUrl}/rest/v1/rpc/get_daily_usage_status`, {
      method: 'POST',
      headers: this.authHeaders(state.userToken),
      body: JSON.stringify({ p_user_id: state.userId, p_timezone: 'Asia/Kolkata' }),
    });
    const usage = usageRes.ok
      ? ((await usageRes.json()) as { submittedCount?: number; dailyLimit?: number })
      : {};

    const next = await this.saveState({
      connectionStatus: linkedinSessionDetected ? 'LinkedIn Session Available' : 'Connected',
      jobsDiscoveredToday: state.jobsDiscoveredToday + evaluated.length,
      jobsEvaluatedToday: state.jobsEvaluatedToday + evaluated.length,
      applicationsSubmittedToday: usage.submittedCount ?? state.applicationsSubmittedToday,
      dailyLimit: usage.dailyLimit ?? DAILY_APPLICATION_LIMIT,
      lastSyncAt: new Date().toISOString(),
      recentMatches: [...evaluated, ...state.recentMatches].slice(0, 10),
    });

    return { state: next, evaluated };
  }

  public async recordConfirmedApplication(discoveredJobId: string): Promise<ExtensionStoredState> {
    const state = await this.getState();
    if (!this.hasSupabaseConfig() || !state.userToken || !state.userId) {
      throw new Error('Connect extension with your jobs$11:11 account first.');
    }

    const res = await fetch(`${this.supabaseUrl}/rest/v1/rpc/submit_job_application_atomic`, {
      method: 'POST',
      headers: this.authHeaders(state.userToken),
      body: JSON.stringify({
        p_user_id: state.userId,
        p_discovered_job_id: discoveredJobId,
        p_resume_id: null,
        p_timezone: 'Asia/Kolkata',
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Application recording failed: ${errText}`);
    }

    const result = (await res.json()) as {
      accepted: boolean;
      reason?: string;
      usage?: { submittedCount: number; dailyLimit: number };
    };

    if (!result.accepted) {
      throw new Error(
        result.reason === 'daily_limit_reached'
          ? 'Daily limit of 20 applications reached. Resets at midnight.'
          : result.reason === 'duplicate_application'
            ? 'You have already applied to this job.'
            : 'Could not record application.',
      );
    }

    return this.saveState({
      applicationsSubmittedToday: result.usage?.submittedCount ?? state.applicationsSubmittedToday + 1,
      dailyLimit: result.usage?.dailyLimit ?? DAILY_APPLICATION_LIMIT,
      recentMatches: state.recentMatches.map((m) =>
        m.discoveredJobId === discoveredJobId ? { ...m, applied: true } : m,
      ),
    });
  }
}
