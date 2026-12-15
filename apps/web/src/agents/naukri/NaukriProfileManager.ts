import type {
  EducationRecord,
  IProfileRepository,
  IResumeRepository,
  ResumeRecord,
  UserJobPreferences,
  UserProfile,
  UUID,
} from '@jobs1111/shared-types';

/**
 * Adapter around shared candidate profile and resumes.
 * Enforces the architectural rule: never create a second independent candidate profile for Naukri.
 */
export class NaukriProfileManager {
  constructor(
    private readonly profileRepo: IProfileRepository,
    private readonly resumeRepo: IResumeRepository,
  ) {}

  public async loadSharedCandidateContext(userId: UUID): Promise<{
    profile: UserProfile | null;
    education: EducationRecord[];
    preferences: UserJobPreferences | null;
    primaryResume: ResumeRecord | null;
  }> {
    const [profile, education, preferences, primaryResume] = await Promise.all([
      this.profileRepo.getProfile(userId),
      this.profileRepo.getEducation(userId),
      this.profileRepo.getPreferences(userId),
      this.resumeRepo.getPrimaryResume(userId),
    ]);
    return { profile, education, preferences, primaryResume };
  }
}
