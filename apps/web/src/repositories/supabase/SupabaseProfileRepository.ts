import type {
  CertificationRecord,
  EducationRecord,
  IProfileRepository,
  ProjectRecord,
  UserJobPreferences,
  UserProfile,
  UUID,
  WorkExperienceRecord,
} from '@jobs1111/shared-types';
import { DEFAULT_TIMEZONE } from '@jobs1111/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';

export class SupabaseProfileRepository implements IProfileRepository {
  constructor(private readonly client: SupabaseClient) {}

  public async getProfile(userId: UUID): Promise<UserProfile | null> {
    const { data, error } = await this.client
      .from('user_profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;

    return {
      id: data.id,
      userId: data.user_id,
      fullName: data.full_name,
      email: data.email,
      phone: data.phone,
      headline: data.headline,
      noticePeriodDays: data.notice_period_days ?? null,
      noticePeriodLabel: data.notice_period_label ?? null,
      timezone: data.timezone || DEFAULT_TIMEZONE,
      onboardingStep: data.onboarding_step,
      onboardingCompleted: data.onboarding_completed,
      samboActivated: data.sambo_activated,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  public async upsertProfile(profile: Partial<UserProfile> & { userId: UUID }): Promise<UserProfile> {
    const payload: Record<string, unknown> = { user_id: profile.userId };
    if (profile.fullName !== undefined) payload.full_name = profile.fullName;
    if (profile.email !== undefined) payload.email = profile.email;
    if (profile.phone !== undefined) payload.phone = profile.phone;
    if (profile.headline !== undefined) payload.headline = profile.headline;
    if (profile.noticePeriodDays !== undefined) payload.notice_period_days = profile.noticePeriodDays;
    if (profile.noticePeriodLabel !== undefined) payload.notice_period_label = profile.noticePeriodLabel;
    if (profile.timezone !== undefined) payload.timezone = profile.timezone;
    if (profile.onboardingStep !== undefined) payload.onboarding_step = profile.onboardingStep;
    if (profile.onboardingCompleted !== undefined) payload.onboarding_completed = profile.onboardingCompleted;
    if (profile.samboActivated !== undefined) payload.sambo_activated = profile.samboActivated;

    const { data, error } = await this.client
      .from('user_profiles')
      .upsert(payload, { onConflict: 'user_id' })
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      userId: data.user_id,
      fullName: data.full_name,
      email: data.email,
      phone: data.phone,
      headline: data.headline,
      noticePeriodDays: data.notice_period_days ?? null,
      noticePeriodLabel: data.notice_period_label ?? null,
      timezone: data.timezone,
      onboardingStep: data.onboarding_step,
      onboardingCompleted: data.onboarding_completed,
      samboActivated: data.sambo_activated,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  public async getEducation(userId: UUID): Promise<EducationRecord[]> {
    const { data, error } = await this.client
      .from('education')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data ?? []).map((row) => ({
      id: row.id,
      userId: row.user_id,
      college: row.college,
      degree: row.degree,
      specialization: row.specialization,
      graduationYear: row.graduation_year,
      academicStatus: row.academic_status,
      cgpaOrPercentage: row.cgpa_or_percentage,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  public async saveEducation(
    userId: UUID,
    record: Omit<EducationRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
  ): Promise<EducationRecord> {
    const { data, error } = await this.client
      .from('education')
      .insert({
        user_id: userId,
        college: record.college,
        degree: record.degree,
        specialization: record.specialization ?? null,
        graduation_year: record.graduationYear ?? null,
        academic_status: record.academicStatus ?? null,
        cgpa_or_percentage: record.cgpaOrPercentage ?? null,
      })
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      userId: data.user_id,
      college: data.college,
      degree: data.degree,
      specialization: data.specialization,
      graduationYear: data.graduation_year,
      academicStatus: data.academic_status,
      cgpaOrPercentage: data.cgpa_or_percentage,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  public async deleteEducation(userId: UUID, id: UUID): Promise<void> {
    const { error } = await this.client.from('education').delete().eq('id', id).eq('user_id', userId);
    if (error) throw error;
  }

  public async getWorkExperience(userId: UUID): Promise<WorkExperienceRecord[]> {
    const { data, error } = await this.client
      .from('work_experience')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      company: r.company,
      roleTitle: r.role_title,
      experienceType: r.experience_type,
      startDate: r.start_date,
      endDate: r.end_date,
      isCurrent: Boolean(r.is_current),
      description: r.description,
    }));
  }

  public async saveWorkExperience(
    userId: UUID,
    record: Omit<WorkExperienceRecord, 'id' | 'userId'>,
  ): Promise<WorkExperienceRecord> {
    const { data, error } = await this.client
      .from('work_experience')
      .insert({
        user_id: userId,
        company: record.company,
        role_title: record.roleTitle,
        experience_type: record.experienceType,
        start_date: record.startDate ?? null,
        end_date: record.endDate ?? null,
        is_current: record.isCurrent,
        description: record.description ?? null,
      })
      .select()
      .single();
    if (error) throw error;
    return {
      id: data.id,
      userId: data.user_id,
      company: data.company,
      roleTitle: data.role_title,
      experienceType: data.experience_type,
      startDate: data.start_date,
      endDate: data.end_date,
      isCurrent: Boolean(data.is_current),
      description: data.description,
    };
  }

  public async deleteWorkExperience(userId: UUID, id: UUID): Promise<void> {
    const { error } = await this.client.from('work_experience').delete().eq('id', id).eq('user_id', userId);
    if (error) throw error;
  }

  public async getProjects(userId: UUID): Promise<ProjectRecord[]> {
    const { data, error } = await this.client
      .from('projects')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      title: r.title,
      description: r.description,
      technologies: r.technologies ?? [],
      url: r.url,
    }));
  }

  public async saveProject(
    userId: UUID,
    record: Omit<ProjectRecord, 'id' | 'userId'>,
  ): Promise<ProjectRecord> {
    const { data, error } = await this.client
      .from('projects')
      .insert({
        user_id: userId,
        title: record.title,
        description: record.description ?? null,
        technologies: record.technologies ?? [],
        url: record.url ?? null,
      })
      .select()
      .single();
    if (error) throw error;
    return {
      id: data.id,
      userId: data.user_id,
      title: data.title,
      description: data.description,
      technologies: data.technologies ?? [],
      url: data.url,
    };
  }

  public async deleteProject(userId: UUID, id: UUID): Promise<void> {
    const { error } = await this.client.from('projects').delete().eq('id', id).eq('user_id', userId);
    if (error) throw error;
  }

  public async getCertifications(userId: UUID): Promise<CertificationRecord[]> {
    const { data, error } = await this.client
      .from('certifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      name: r.name,
      issuer: r.issuer,
      issueYear: r.issue_year,
    }));
  }

  public async saveCertification(
    userId: UUID,
    record: Omit<CertificationRecord, 'id' | 'userId'>,
  ): Promise<CertificationRecord> {
    const { data, error } = await this.client
      .from('certifications')
      .insert({
        user_id: userId,
        name: record.name,
        issuer: record.issuer ?? null,
        issue_year: record.issueYear ?? null,
      })
      .select()
      .single();
    if (error) throw error;
    return {
      id: data.id,
      userId: data.user_id,
      name: data.name,
      issuer: data.issuer,
      issueYear: data.issue_year,
    };
  }

  public async deleteCertification(userId: UUID, id: UUID): Promise<void> {
    const { error } = await this.client.from('certifications').delete().eq('id', id).eq('user_id', userId);
    if (error) throw error;
  }

  public async getPreferences(userId: UUID): Promise<UserJobPreferences | null> {
    const [prefRes, rolesRes, locsRes, empRes, salRes] = await Promise.all([
      this.client.from('user_preferences').select('*').eq('user_id', userId).maybeSingle(),
      this.client.from('preferred_roles').select('*').eq('user_id', userId),
      this.client.from('preferred_locations').select('*').eq('user_id', userId),
      this.client.from('employment_preferences').select('*').eq('user_id', userId),
      this.client.from('salary_preferences').select('*').eq('user_id', userId).maybeSingle(),
    ]);

    if (prefRes.error) throw prefRes.error;
    if (!prefRes.data) return null;

    const roles = (rolesRes.data ?? []).filter((r) => !r.is_custom).map((r) => r.role_name);
    const customRoles = (rolesRes.data ?? []).filter((r) => r.is_custom).map((r) => r.role_name);
    const locations = (locsRes.data ?? []).map((l) => l.location_name);
    const employmentTypes = (empRes.data ?? []).map((e) => e.employment_type);

    return {
      id: prefRes.data.id,
      userId,
      roles,
      customRoles,
      employmentTypes,
      experienceLevel: prefRes.data.experience_level,
      locations,
      workPreferences: prefRes.data.work_preferences ?? [],
      fullTimeSalaryRange: salRes.data?.full_time_range ?? null,
      internshipStipendRange: salRes.data?.internship_stipend_range ?? null,
      customSalaryExpectation: salRes.data?.custom_expectation ?? null,
      preferredIndustries: prefRes.data.preferred_industries ?? [],
      preferredCompanySizes: prefRes.data.preferred_company_sizes ?? [],
      requiredTechnologies: prefRes.data.required_technologies ?? [],
      technologiesToLearn: prefRes.data.technologies_to_learn ?? [],
      excludedCompanies: prefRes.data.excluded_companies ?? [],
      excludedJobTypes: prefRes.data.excluded_job_types ?? [],
      otherPreferences: prefRes.data.other_preferences ?? null,
      minimumMatchScore: prefRes.data.minimum_match_score ?? 65,
      updatedAt: prefRes.data.updated_at,
    };
  }

  public async upsertPreferences(
    userId: UUID,
    prefs: Partial<UserJobPreferences>,
  ): Promise<UserJobPreferences> {
    await this.client.from('user_preferences').upsert(
      {
        user_id: userId,
        experience_level: prefs.experienceLevel ?? 'Fresher',
        work_preferences: prefs.workPreferences ?? [],
        preferred_industries: prefs.preferredIndustries ?? [],
        preferred_company_sizes: prefs.preferredCompanySizes ?? [],
        required_technologies: prefs.requiredTechnologies ?? [],
        technologies_to_learn: prefs.technologiesToLearn ?? [],
        excluded_companies: prefs.excludedCompanies ?? [],
        excluded_job_types: prefs.excludedJobTypes ?? [],
        other_preferences: prefs.otherPreferences ?? null,
        minimum_match_score: prefs.minimumMatchScore ?? 65,
      },
      { onConflict: 'user_id' },
    );

    if (prefs.roles || prefs.customRoles) {
      await this.client.from('preferred_roles').delete().eq('user_id', userId);
      const roleRows = [
        ...(prefs.roles ?? []).map((role_name) => ({ user_id: userId, role_name, is_custom: false })),
        ...(prefs.customRoles ?? []).map((role_name) => ({ user_id: userId, role_name, is_custom: true })),
      ];
      if (roleRows.length > 0) await this.client.from('preferred_roles').insert(roleRows);
    }

    if (prefs.locations) {
      await this.client.from('preferred_locations').delete().eq('user_id', userId);
      if (prefs.locations.length > 0) {
        await this.client.from('preferred_locations').insert(
          prefs.locations.map((location_name) => ({ user_id: userId, location_name, is_custom: false })),
        );
      }
    }

    if (prefs.employmentTypes) {
      await this.client.from('employment_preferences').delete().eq('user_id', userId);
      if (prefs.employmentTypes.length > 0) {
        await this.client.from('employment_preferences').insert(
          prefs.employmentTypes.map((employment_type) => ({ user_id: userId, employment_type })),
        );
      }
    }

    if (
      prefs.fullTimeSalaryRange !== undefined ||
      prefs.internshipStipendRange !== undefined ||
      prefs.customSalaryExpectation !== undefined
    ) {
      await this.client.from('salary_preferences').upsert(
        {
          user_id: userId,
          full_time_range: prefs.fullTimeSalaryRange ?? null,
          internship_stipend_range: prefs.internshipStipendRange ?? null,
          custom_expectation: prefs.customSalaryExpectation ?? null,
        },
        { onConflict: 'user_id' },
      );
    }

    const updated = await this.getPreferences(userId);
    if (!updated) throw new Error('Failed to load updated preferences');
    return updated;
  }
}
