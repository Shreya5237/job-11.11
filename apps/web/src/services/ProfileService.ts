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
import {
  certificationInputSchema,
  educationInputSchema,
  jobPreferencesSchema,
  projectInputSchema,
  workExperienceInputSchema,
} from '@jobs1111/validation';
import { ValidationError } from '@jobs1111/shared-utils';

export class ProfileService {
  constructor(private readonly profileRepo: IProfileRepository) {}

  public async getOrCreateProfile(userId: UUID, email = '', fullName = ''): Promise<UserProfile> {
    const existing = await this.profileRepo.getProfile(userId);
    if (existing) return existing;
    return this.profileRepo.upsertProfile({ userId, email, fullName, onboardingStep: 1 });
  }

  public async updateProfile(profile: Partial<UserProfile> & { userId: UUID }): Promise<UserProfile> {
    return this.profileRepo.upsertProfile(profile);
  }

  public async saveOnboardingStep(userId: UUID, step: number): Promise<UserProfile> {
    return this.profileRepo.upsertProfile({
      userId,
      onboardingStep: Math.max(1, Math.min(10, step)),
    });
  }

  public async activateSambo(userId: UUID): Promise<UserProfile> {
    return this.profileRepo.upsertProfile({
      userId,
      onboardingStep: 10,
      onboardingCompleted: true,
      samboActivated: true,
    });
  }

  public async getEducation(userId: UUID): Promise<EducationRecord[]> {
    return this.profileRepo.getEducation(userId);
  }

  public async addEducation(
    userId: UUID,
    input: Omit<EducationRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
  ): Promise<EducationRecord> {
    const parsed = educationInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError('Invalid educational details', parsed.error.flatten());
    }
    return this.profileRepo.saveEducation(userId, parsed.data);
  }

  public async deleteEducation(userId: UUID, id: UUID): Promise<void> {
    await this.profileRepo.deleteEducation?.(userId, id);
  }

  public async getWorkExperience(userId: UUID): Promise<WorkExperienceRecord[]> {
    return (await this.profileRepo.getWorkExperience?.(userId)) ?? [];
  }

  public async addWorkExperience(
    userId: UUID,
    input: Omit<WorkExperienceRecord, 'id' | 'userId'>,
  ): Promise<WorkExperienceRecord> {
    const parsed = workExperienceInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError('Invalid work experience', parsed.error.flatten());
    }
    if (!this.profileRepo.saveWorkExperience) {
      throw new Error('Work experience repository method unavailable');
    }
    return this.profileRepo.saveWorkExperience(userId, parsed.data);
  }

  public async deleteWorkExperience(userId: UUID, id: UUID): Promise<void> {
    await this.profileRepo.deleteWorkExperience?.(userId, id);
  }

  public async getProjects(userId: UUID): Promise<ProjectRecord[]> {
    return (await this.profileRepo.getProjects?.(userId)) ?? [];
  }

  public async addProject(
    userId: UUID,
    input: Omit<ProjectRecord, 'id' | 'userId'>,
  ): Promise<ProjectRecord> {
    const parsed = projectInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError('Invalid project details', parsed.error.flatten());
    }
    if (!this.profileRepo.saveProject) {
      throw new Error('Projects repository method unavailable');
    }
    return this.profileRepo.saveProject(userId, parsed.data);
  }

  public async deleteProject(userId: UUID, id: UUID): Promise<void> {
    await this.profileRepo.deleteProject?.(userId, id);
  }

  public async getCertifications(userId: UUID): Promise<CertificationRecord[]> {
    return (await this.profileRepo.getCertifications?.(userId)) ?? [];
  }

  public async addCertification(
    userId: UUID,
    input: Omit<CertificationRecord, 'id' | 'userId'>,
  ): Promise<CertificationRecord> {
    const parsed = certificationInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError('Invalid certification details', parsed.error.flatten());
    }
    if (!this.profileRepo.saveCertification) {
      throw new Error('Certifications repository method unavailable');
    }
    return this.profileRepo.saveCertification(userId, parsed.data);
  }

  public async deleteCertification(userId: UUID, id: UUID): Promise<void> {
    await this.profileRepo.deleteCertification?.(userId, id);
  }

  public async getPreferences(userId: UUID): Promise<UserJobPreferences | null> {
    return this.profileRepo.getPreferences(userId);
  }

  public async savePreferences(
    userId: UUID,
    prefs: Partial<UserJobPreferences>,
    requireFullValidation = false,
  ): Promise<UserJobPreferences> {
    if (requireFullValidation) {
      const parsed = jobPreferencesSchema.safeParse(prefs);
      if (!parsed.success) {
        throw new ValidationError('Invalid job preferences', parsed.error.flatten());
      }
      return this.profileRepo.upsertPreferences(userId, parsed.data);
    }
    return this.profileRepo.upsertPreferences(userId, prefs);
  }
}
