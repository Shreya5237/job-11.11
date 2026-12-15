import type { AIModelProvider } from '@jobs1111/shared-types';
import { PlatformProviderRegistry } from '@jobs1111/shared-utils';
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
  SupabasePortalConnectionRepository,
  SupabaseSchedulerRepository,
} from '@/repositories/supabase/SupabaseSupportRepositories';
import { SupabaseSubmissionRepository } from '@/repositories/supabase/SupabaseSubmissionRepository';
import {
  LocalAgentRepository,
  LocalApplicationRepository,
  LocalExtensionRepository,
  LocalJobRepository,
  LocalNotificationRepository,
  LocalPortalConnectionRepository,
  LocalProfileRepository,
  LocalResumeRepository,
  LocalSchedulerRepository,
  LocalStoreContext,
  LocalSubmissionRepository,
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
import { SchedulerService } from './SchedulerService';
import { SubmissionPolicyEngine } from './SubmissionPolicyEngine';
import { ATSConnectorRegistry } from './ats/ATSConnectors';
import { EmailApplicationService } from './EmailApplicationService';
import { ApplicationPrepService } from './ApplicationPrepService';
import { SubmissionRouter } from './SubmissionRouter';
import { EligibilityChecker, ResumeTailor, SkillExtractor } from './ai/SharedAIServices';
import { AgentOrchestrator } from '../agents/AgentOrchestrator';
import { LinkedInAgent } from '../agents/linkedin/LinkedInAgent';
import { NaukriAgent } from '../agents/naukri/NaukriAgent';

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
  schedulerService: SchedulerService;
  policyEngine: SubmissionPolicyEngine;
  atsRegistry: ATSConnectorRegistry;
  emailApplicationService: EmailApplicationService;
  applicationPrepService: ApplicationPrepService;
  submissionRouter: SubmissionRouter;
  submissionRepo: SupabaseSubmissionRepository | LocalSubmissionRepository;
  portalConnectionRepo: SupabasePortalConnectionRepository | LocalPortalConnectionRepository;
  linkedInAgent: LinkedInAgent;
  naukriAgent: NaukriAgent;
  agentOrchestrator: AgentOrchestrator;
  skillExtractor: SkillExtractor;
  resumeTailor: ResumeTailor;
  eligibilityChecker: EligibilityChecker;
  localContext?: LocalStoreContext;
}

export function createAppServices(forceLocal = false): AppServices {
  const useSupabase = !forceLocal && isSupabaseConfigured && supabase !== null;
  const platformRegistry = new PlatformProviderRegistry();
  const policyEngine = new SubmissionPolicyEngine();

  if (useSupabase && supabase) {
    const aiProvider = new NemotronEdgeProvider(supabase);
    const profileRepo = new SupabaseProfileRepository(supabase);
    const resumeRepo = new SupabaseResumeRepository(supabase);
    const jobRepo = new SupabaseJobRepository(supabase);
    const appRepo = new SupabaseApplicationRepository(supabase);
    const agentRepo = new SupabaseAgentRepository(supabase);
    const notifRepo = new SupabaseNotificationRepository(supabase);
    const extRepo = new SupabaseExtensionRepository(supabase);
    const schedulerRepo = new SupabaseSchedulerRepository(supabase);
    const submissionRepo = new SupabaseSubmissionRepository(supabase);
    const portalConnectionRepo = new SupabasePortalConnectionRepository(supabase);

    const notificationService = new NotificationService(notifRepo);
    const dailyLimitService = new DailyLimitService(appRepo);
    const profileService = new ProfileService(profileRepo);
    const resumeParser = new ResumeParser(aiProvider);
    const jobDiscoveryService = new JobDiscoveryService(jobRepo, appRepo, platformRegistry);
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
    const samboAgentService = new SamboAgentService(agentRepo, contextBuilder, aiProvider, profileService);
    const linkedInService = new LinkedInIntegrationService(extRepo, notificationService);
    const schedulerService = new SchedulerService(
      schedulerRepo,
      jobRepo,
      agentRepo,
      jobMatchingService,
      dailyLimitService,
      notificationService,
    );
    const atsRegistry = new ATSConnectorRegistry(supabase);
    const emailApplicationService = new EmailApplicationService(submissionRepo, supabase);
    const applicationPrepService = new ApplicationPrepService(
      submissionRepo,
      profileRepo,
      resumeRepo,
      appRepo,
      extRepo,
      policyEngine,
      atsRegistry,
      aiProvider,
      portalConnectionRepo,
    );
    const submissionRouter = new SubmissionRouter(
      submissionRepo,
      profileRepo,
      resumeRepo,
      applicationService,
      notificationService,
      policyEngine,
      atsRegistry,
      emailApplicationService,
      dailyLimitService,
    );
    const linkedInAgent = new LinkedInAgent(
      jobDiscoveryService,
      applicationPrepService,
      submissionRouter,
      linkedInService,
      extRepo,
      appRepo,
      policyEngine,
      portalConnectionRepo,
    );
    const naukriAgent = new NaukriAgent(
      jobDiscoveryService,
      applicationPrepService,
      submissionRouter,
      profileRepo,
      resumeRepo,
      extRepo,
      appRepo,
      policyEngine,
      aiProvider,
      portalConnectionRepo,
    );
    const agentOrchestrator = new AgentOrchestrator([linkedInAgent, naukriAgent]);
    const skillExtractor = new SkillExtractor(aiProvider);
    const resumeTailor = new ResumeTailor(aiProvider);
    const eligibilityChecker = new EligibilityChecker();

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
      schedulerService,
      policyEngine,
      atsRegistry,
      emailApplicationService,
      applicationPrepService,
      submissionRouter,
      submissionRepo,
      portalConnectionRepo,
      linkedInAgent,
      naukriAgent,
      agentOrchestrator,
      skillExtractor,
      resumeTailor,
      eligibilityChecker,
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
  const schedulerRepo = new LocalSchedulerRepository(localContext);
  const submissionRepo = new LocalSubmissionRepository(localContext);
  const portalConnectionRepo = new LocalPortalConnectionRepository(localContext);

  const notificationService = new NotificationService(notifRepo);
  const dailyLimitService = new DailyLimitService(appRepo);
  const profileService = new ProfileService(profileRepo);
  const resumeParser = new ResumeParser(aiProvider);
  const jobDiscoveryService = new JobDiscoveryService(jobRepo, appRepo, platformRegistry);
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
  const samboAgentService = new SamboAgentService(agentRepo, contextBuilder, aiProvider, profileService);
  const linkedInService = new LinkedInIntegrationService(extRepo, notificationService);
  const schedulerService = new SchedulerService(
    schedulerRepo,
    jobRepo,
    agentRepo,
    jobMatchingService,
    dailyLimitService,
    notificationService,
  );
  const atsRegistry = new ATSConnectorRegistry(null);
  const emailApplicationService = new EmailApplicationService(submissionRepo, null);
  const applicationPrepService = new ApplicationPrepService(
    submissionRepo,
    profileRepo,
    resumeRepo,
    appRepo,
    extRepo,
    policyEngine,
    atsRegistry,
    aiProvider,
    portalConnectionRepo,
  );
  const submissionRouter = new SubmissionRouter(
    submissionRepo,
    profileRepo,
    resumeRepo,
    applicationService,
    notificationService,
    policyEngine,
    atsRegistry,
    emailApplicationService,
    dailyLimitService,
  );
  const linkedInAgent = new LinkedInAgent(
    jobDiscoveryService,
    applicationPrepService,
    submissionRouter,
    linkedInService,
    extRepo,
    appRepo,
    policyEngine,
    portalConnectionRepo,
  );
  const naukriAgent = new NaukriAgent(
    jobDiscoveryService,
    applicationPrepService,
    submissionRouter,
    profileRepo,
    resumeRepo,
    extRepo,
    appRepo,
    policyEngine,
    aiProvider,
    portalConnectionRepo,
  );
  const agentOrchestrator = new AgentOrchestrator([linkedInAgent, naukriAgent]);
  const skillExtractor = new SkillExtractor(aiProvider);
  const resumeTailor = new ResumeTailor(aiProvider);
  const eligibilityChecker = new EligibilityChecker();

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
    schedulerService,
    policyEngine,
    atsRegistry,
    emailApplicationService,
    applicationPrepService,
    submissionRouter,
    submissionRepo,
    portalConnectionRepo,
    linkedInAgent,
    naukriAgent,
    agentOrchestrator,
    skillExtractor,
    resumeTailor,
    eligibilityChecker,
    localContext,
  };
}
