import { DAILY_APPLICATION_LIMIT } from '@jobs1111/shared-types';
import { LinkedInPlatformProvider } from '@jobs1111/shared-utils';
import type { ExtensionStoredState, ExtractedLinkedInJob } from '../types/messages';

const platformProvider = new LinkedInPlatformProvider();

const DEFAULT_EXT_STATE: ExtensionStoredState = {
  connected: false,
  connectionStatus: 'Disconnected',
  samboStatus: 'active',
  userToken: null,
  jobsDiscoveredToday: 0,
  jobsEvaluatedToday: 0,
  applicationsSubmittedToday: 0,
  dailyLimit: DAILY_APPLICATION_LIMIT,
  lastSyncAt: null,
  webAppUrl: import.meta.env.VITE_EXTENSION_WEB_APP_URL || 'http://localhost:5173',
};

/**
 * Secure backend client for Sambo Chrome Extension.
 * Never stores LinkedIn credentials, cookies, or NVIDIA API keys.
 * Uses user-authorized jobs$11:11 session JWT only.
 */
export class ExtensionBackendClient {
  private readonly supabaseUrl = (import.meta.env.VITE_EXTENSION_SUPABASE_URL as string | undefined) || '';
  private readonly supabaseAnonKey = (import.meta.env.VITE_EXTENSION_SUPABASE_ANON_KEY as string | undefined) || '';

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

  public async syncDiscoveredJob(
    job: ExtractedLinkedInJob,
    linkedinSessionDetected: boolean,
  ): Promise<ExtensionStoredState> {
    const state = await this.getState();
    if (!state.connected || !state.userToken) {
      return state;
    }
    if (state.samboStatus === 'paused') {
      return state;
    }

    const normalizedUrl = platformProvider.normalizeJobUrl(job.jobUrl);
    const externalId = platformProvider.extractExternalJobId(normalizedUrl) || job.externalJobId;

    if (
      this.supabaseUrl &&
      this.supabaseAnonKey &&
      !this.supabaseUrl.includes('your-project-ref')
    ) {
      const response = await fetch(`${this.supabaseUrl}/functions/v1/extension-sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${state.userToken}`,
          'apikey': this.supabaseAnonKey,
        },
        body: JSON.stringify({
          extensionVersion: '1.0.0',
          linkedinSessionDetected,
          discoveredJobs: [
            {
              platform: 'linkedin',
              externalJobId: externalId,
              jobUrl: normalizedUrl,
              title: job.title,
              company: job.company,
              location: job.location,
              employmentType: job.employmentType,
              description: job.description,
            },
          ],
        }),
      });

      if (!response.ok) {
        return this.saveState({
          connectionStatus: 'Needs Attention',
        });
      }

      const payload = await response.json();
      return this.saveState({
        connectionStatus: linkedinSessionDetected ? 'LinkedIn Session Available' : 'Connected',
        jobsDiscoveredToday: state.jobsDiscoveredToday + (payload.syncedCount ?? 1),
        applicationsSubmittedToday: payload.usage?.submittedCount ?? state.applicationsSubmittedToday,
        dailyLimit: payload.usage?.dailyLimit ?? DAILY_APPLICATION_LIMIT,
        lastSyncAt: new Date().toISOString(),
      });
    }

    // Local/unconfigured fallback updates local extension activity cleanly
    return this.saveState({
      connectionStatus: linkedinSessionDetected ? 'LinkedIn Session Available' : 'Connected',
      jobsDiscoveredToday: state.jobsDiscoveredToday + 1,
      lastSyncAt: new Date().toISOString(),
    });
  }
}
