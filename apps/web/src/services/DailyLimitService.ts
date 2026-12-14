import {
  DAILY_APPLICATION_LIMIT,
  type DailyApplicationUsage,
  type IDailyLimitRepository,
  type UUID,
} from '@jobs1111/shared-types';
import { DailyLimitReachedError } from '@jobs1111/shared-utils';

export class DailyLimitService {
  constructor(private readonly dailyLimitRepo: IDailyLimitRepository) {}

  public async getUsage(userId: UUID, timezone: string): Promise<DailyApplicationUsage> {
    const usage = await this.dailyLimitRepo.getDailyUsage(userId, timezone);
    return {
      ...usage,
      dailyLimit: Math.min(usage.dailyLimit, DAILY_APPLICATION_LIMIT),
    };
  }

  public async getRemainingCount(userId: UUID, timezone: string): Promise<number> {
    const usage = await this.getUsage(userId, timezone);
    return Math.max(0, usage.dailyLimit - usage.submittedCount);
  }

  public async assertCanSubmit(userId: UUID, timezone: string): Promise<DailyApplicationUsage> {
    const usage = await this.getUsage(userId, timezone);
    if (usage.submittedCount >= usage.dailyLimit) {
      throw new DailyLimitReachedError(usage.dailyLimit, usage.nextResetAt);
    }
    return usage;
  }
}
