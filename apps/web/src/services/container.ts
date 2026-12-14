import type { AIModelProvider } from '@jobs1111/shared-types';
import { LinkedInPlatformProvider } from '@jobs1111/shared-utils';
import { isSupabaseConfigured, supabase } from '@/integrations/supabase/client';
import { NemotronEdgeProvider } from '@/integrations/ai/NemotronEdgeProvider';
import { LocalHeuristicAIProvider } from '@/integrations/ai/LocalHeuristicAIProvider';
import { LocalServerNemotronProvider } from '@/integrations/ai/LocalServerNemotronProvider';
import { SupabaseProfileRepository } from '@/repositories/supabase/SupabaseProfileRepository';
import { SupabaseResumeRepository } from '@/repositories/supabase/SupabaseResumeRepository';
import { SupabaseJobRepository } from '@/repositories/supabase/SupabaseJobRepository';
import { SupabaseApplicationRepository } from '@/repositories/supabase/SupabaseApplicationRepository';
import {
  SupabaseAgentRepository,
  SupabaseExtensionRepository,
  SupabaseNotificationRepository,
} from '@/repositories/supabase/SupabaseSupportRepositories';
import {
  LocalAgentRepository,
  LocalApplicationRepository,
  LocalExtensionRepository,
  LocalJobRepository,
  LocalNotificationRepository,
  LocalProfileRepository,
  LocalResumeRepository,
  LocalStoreContext,
} from '@/repositories/local/LocalStoreRepositories';
import { ResumeParser } from './ResumeParser';
import { ProfileService } from './ProfileService';
import { NotificationService } from './NotificationService';
import { DailyLimitService } from './DailyLimitService';
import { JobDiscoveryService } from './JobDiscoveryService';
import { JobMatchingService } from './JobMatchingService';
import { ApplicationService } from './ApplicationService';
import { AgentContextBuilder, SamboAgentService } from './SamboAgentService';
import { LinkedInIntegrationService } from './LinkedInIntegrationService';

export interface AppServices {
  mode: 'supabase' | 'local';
  aiProvider: AIModelProvider;
  resumeParser: ResumeParser;
  profileService: ProfileService;
  resumeRepo: SupabaseResumeRepository | LocalResumeRepository;
  notificationService: NotificationService;
  dailyLimitService: DailyLimitService;
  jobDiscoveryService: JobDiscoveryService;
  jobMatchingService: JobMatchingService;
  applicationService: ApplicationService;
  samboAgentService: SamboAgentService;
  linkedInService: LinkedInIntegrationService;
  localContext?: LocalStoreContext;
}

export function createAppServices(forceLocal = false): AppServices {
  const useSupabase = !forceLocal && isSupabaseConfigured && supabase !== null;
  const platformProvider = new LinkedInPlatformProvider();

  if (useSupabase && supabase) {
    const aiProvider = new NemotronEdgeProvider(supabase);
    const profileRepo = new SupabaseProfileRepository(supabase);
    const resumeRepo = new SupabaseResumeRepository(supabase);
    const jobRepo = new SupabaseJobRepository(supabase);
    const appRepo = new SupabaseApplicationRepository(supabase);
    const agentRepo = new SupabaseAgentRepository(supabase);
    const notifRepo = new SupabaseNotificationRepository(supabase);
    const extRepo = new SupabaseExtensionRepository(supabase);

    const notificationService = new NotificationService(notifRepo);
    const dailyLimitService = new DailyLimitService(appRepo);
    const profileService = new ProfileService(profileRepo);
    const resumeParser = new ResumeParser(aiProvider);
    const jobDiscoveryService = new JobDiscoveryService(jobRepo, appRepo, platformProvider);
    const jobMatchingService = new JobMatchingService(
      jobRepo,
      profileRepo,
      resumeRepo,
      agentRepo,
      appRepo,
      notificationService,
      aiProvider,
    );
    const applicationService = new ApplicationService(appRepo, dailyLimitService, notificationService);
    const contextBuilder = new AgentContextBuilder(
      profileRepo,
      resumeRepo,
      jobRepo,
      appRepo,
      dailyLimitService,
      agentRepo,
    );
    const samboAgentService = new SamboAgentService(agentRepo, contextBuilder, aiProvider);
    const linkedInService = new LinkedInIntegrationService(extRepo, notificationService);

    return {
      mode: 'supabase',
      aiProvider,
      resumeParser,
      profileService,
      resumeRepo,
      notificationService,
      dailyLimitService,
      jobDiscoveryService,
      jobMatchingService,
      applicationService,
      samboAgentService,
      linkedInService,
    };
  }

  const localContext = new LocalStoreContext();
  const aiProvider =
    typeof window !== 'undefined'
      ? new LocalServerNemotronProvider()
      : new LocalHeuristicAIProvider();
  const profileRepo = new LocalProfileRepository(localContext);
  const resumeRepo = new LocalResumeRepository(localContext);
  const jobRepo = new LocalJobRepository(localContext);
  const appRepo = new LocalApplicationRepository(localContext);
  const agentRepo = new LocalAgentRepository(localContext);
  const notifRepo = new LocalNotificationRepository(localContext);
  const extRepo = new LocalExtensionRepository(localContext);

  const notificationService = new NotificationService(notifRepo);
  const dailyLimitService = new DailyLimitService(appRepo);
  const profileService = new ProfileService(profileRepo);
  const resumeParser = new ResumeParser(aiProvider);
  const jobDiscoveryService = new JobDiscoveryService(jobRepo, appRepo, platformProvider);
  const jobMatchingService = new JobMatchingService(
    jobRepo,
    profileRepo,
    resumeRepo,
    agentRepo,
    appRepo,
    notificationService,
    aiProvider,
  );
  const applicationService = new ApplicationService(appRepo, dailyLimitService, notificationService);
  const contextBuilder = new AgentContextBuilder(
    profileRepo,
    resumeRepo,
    jobRepo,
    appRepo,
    dailyLimitService,
    agentRepo,
  );
  const samboAgentService = new SamboAgentService(agentRepo, contextBuilder, aiProvider);
  const linkedInService = new LinkedInIntegrationService(extRepo, notificationService);

  return {
    mode: 'local',
    aiProvider,
    resumeParser,
    profileService,
    resumeRepo,
    notificationService,
    dailyLimitService,
    jobDiscoveryService,
    jobMatchingService,
    applicationService,
    samboAgentService,
    linkedInService,
    localContext,
  };
}
