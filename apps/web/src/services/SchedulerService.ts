import type {
  AutomationRun,
  AutomationSchedule,
  IAgentRepository,
  IJobRepository,
  ISchedulerRepository,
  UUID,
} from '@jobs1111/shared-types';
import { automationScheduleSchema } from '@jobs1111/validation';
import { ValidationError } from '@jobs1111/shared-utils';
import type { JobMatchingService } from './JobMatchingService.js';
import type { NotificationService } from './NotificationService.js';
import type { DailyLimitService } from './DailyLimitService.js';

export class SchedulerService {
  constructor(
    private readonly schedulerRepo: ISchedulerRepository,
    private readonly jobRepo: IJobRepository,
    private readonly agentRepo: IAgentRepository,
    private readonly jobMatchingService: JobMatchingService,
    private readonly dailyLimitService: DailyLimitService,
    private readonly notificationService: NotificationService,
  ) {}

  public async getSchedule(userId: UUID): Promise<AutomationSchedule> {
    return this.schedulerRepo.getSchedule(userId);
  }

  public async saveSchedule(userId: UUID, patch: Partial<AutomationSchedule>): Promise<AutomationSchedule> {
    const current = await this.schedulerRepo.getSchedule(userId);
    const merged = { ...current, ...patch };
    const parsed = automationScheduleSchema.safeParse({
      enabled: merged.enabled,
      cadence: merged.cadence,
      runTimeLocal: merged.runTimeLocal,
      timezone: merged.timezone,
      locationFilters: merged.locationFilters,
      minMatchScore: merged.minMatchScore,
      maxDailyLimit: merged.maxDailyLimit,
    });
    if (!parsed.success) {
      throw new ValidationError('Invalid automation schedule', parsed.error.flatten());
    }

    const nextRunAt =
      parsed.data.enabled && parsed.data.cadence !== 'manual'
        ? this.computeNextRunTimestamp(parsed.data.runTimeLocal)
        : null;

    return this.schedulerRepo.upsertSchedule(userId, {
      ...parsed.data,
      nextRunAt,
    });
  }

  public async listRuns(userId: UUID, limit = 20): Promise<AutomationRun[]> {
    return this.schedulerRepo.listRuns(userId, limit);
  }

  /**
   * Executes a user-authorized discovery evaluation & shortlist workflow:
   * - Respects Sambo pause/resume state and daily limit
   * - Filters discovered jobs by schedule locationFilters & minMatchScore
   * - Shortlists qualifying matches for user-confirmed browser application
   * - Never submits external applications without authorization
   */
  public async runEvaluationPass(
    userId: UUID,
    triggerType: 'scheduled' | 'manual' = 'manual',
  ): Promise<AutomationRun> {
    const startedAt = new Date().toISOString();
    const [schedule, agentSettings] = await Promise.all([
      this.schedulerRepo.getSchedule(userId),
      this.agentRepo.getSettings(userId),
    ]);

    if (agentSettings.status === 'paused') {
      const pausedRun = await this.schedulerRepo.recordRun({
        userId,
        scheduleId: schedule.id,
        triggerType,
        status: 'paused',
        jobsProcessed: 0,
        matchesFound: 0,
        summary: 'Skipped because Sambo is currently paused.',
        startedAt,
        completedAt: new Date().toISOString(),
      });
      return pausedRun;
    }

    try {
      const [jobs, usage] = await Promise.all([
        this.jobRepo.listDiscoveredJobs(userId),
        this.dailyLimitService.getUsage(userId, schedule.timezone),
      ]);

      const locationFiltersLower = schedule.locationFilters.map((l) => l.toLowerCase());
      const filteredJobs = jobs.filter((j) => {
        if (locationFiltersLower.length === 0) return true;
        const jobLoc = (j.location ?? '').toLowerCase();
        return locationFiltersLower.some((loc) => jobLoc.includes(loc));
      });

      const slice = filteredJobs.slice(0, schedule.maxDailyLimit);
      let matchesFound = 0;

      for (const job of slice) {
        const match = job.match ?? (await this.jobMatchingService.evaluateJob(userId, job));
        if (match.matchScore >= schedule.minMatchScore) {
          matchesFound += 1;
          await this.jobRepo.updateJobFlags?.(userId, job.id, { isShortlisted: true });
        }
      }

      const remaining = Math.max(0, usage.dailyLimit - usage.submittedCount);
      const summary = `Evaluated ${slice.length} job(s); shortlisted ${matchesFound} match(es) >= ${schedule.minMatchScore}%.`;

      await this.schedulerRepo.upsertSchedule(userId, {
        lastRunAt: new Date().toISOString(),
        nextRunAt:
          schedule.enabled && schedule.cadence !== 'manual'
            ? this.computeNextRunTimestamp(schedule.runTimeLocal)
            : null,
      });

      await this.notificationService.sendDailySummary(userId, {
        discovered: jobs.length,
        matched: matchesFound,
        submitted: usage.submittedCount,
        remaining,
      });

      return this.schedulerRepo.recordRun({
        userId,
        scheduleId: schedule.id,
        triggerType,
        status: 'completed',
        jobsProcessed: slice.length,
        matchesFound,
        summary,
        startedAt,
        completedAt: new Date().toISOString(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scheduled evaluation failed';
      await this.notificationService.send({
        userId,
        type: 'application_failed',
        title: 'Automation Run Failed',
        message: msg,
        actionUrl: '/dashboard',
      });

      return this.schedulerRepo.recordRun({
        userId,
        scheduleId: schedule.id,
        triggerType,
        status: 'failed',
        jobsProcessed: 0,
        matchesFound: 0,
        errorMessage: msg,
        startedAt,
        completedAt: new Date().toISOString(),
      });
    }
  }

  private computeNextRunTimestamp(runTimeLocal: string): string {
    const [hStr, mStr] = runTimeLocal.split(':');
    const now = new Date();
    const candidate = new Date(now);
    candidate.setHours(Number(hStr || 9), Number(mStr || 0), 0, 0);
    if (candidate <= now) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate.toISOString();
  }
}
