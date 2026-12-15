import {
  DAILY_APPLICATION_LIMIT,
  type DailyApplicationUsage,
  type IDailyLimitRepository,
  type QuotaReservation,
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
    const reservations = (await this.dailyLimitRepo.listQuotaReservations?.(userId, timezone)) ?? [];
    const heldCount = reservations.filter((r) => r.status === 'reserved' || r.status === 'uncertain').length;
    return Math.max(0, usage.dailyLimit - usage.submittedCount - heldCount);
  }

  public async assertCanSubmit(userId: UUID, timezone: string): Promise<DailyApplicationUsage> {
    const usage = await this.getUsage(userId, timezone);
    if (usage.submittedCount >= usage.dailyLimit) {
      throw new DailyLimitReachedError(usage.dailyLimit, usage.nextResetAt);
    }
    return usage;
  }

  public async reserveSlot(
    userId: UUID,
    discoveredJobId: UUID,
    timezone: string,
  ): Promise<{ reserved: boolean; reservation?: QuotaReservation; reason?: string }> {
    if (!this.dailyLimitRepo.reserveQuotaSlot) {
      const usage = await this.getUsage(userId, timezone);
      if (usage.submittedCount >= usage.dailyLimit) {
        return { reserved: false, reason: 'quota_exhausted' };
      }
      return { reserved: true };
    }
    return this.dailyLimitRepo.reserveQuotaSlot(userId, discoveredJobId, timezone);
  }

  public async releaseSlot(userId: UUID, discoveredJobId: UUID): Promise<void> {
    await this.dailyLimitRepo.releaseQuotaSlot?.(userId, discoveredJobId);
  }

  public async markUncertain(userId: UUID, discoveredJobId: UUID): Promise<void> {
    await this.dailyLimitRepo.markQuotaUncertain?.(userId, discoveredJobId);
  }

  public async listReservations(userId: UUID, timezone: string): Promise<QuotaReservation[]> {
    return (await this.dailyLimitRepo.listQuotaReservations?.(userId, timezone)) ?? [];
  }
}
