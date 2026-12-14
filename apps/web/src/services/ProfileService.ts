import type {
  EducationRecord,
  IProfileRepository,
  UserJobPreferences,
  UserProfile,
  UUID,
} from '@jobs1111/shared-types';
import { educationInputSchema, jobPreferencesSchema } from '@jobs1111/validation';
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
