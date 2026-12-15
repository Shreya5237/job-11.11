# Architecture Overview (SOLID & Security)

## SOLID Principles Applied

1. **Single Responsibility Principle (SRP)**
   - `ResumeParser` (`apps/web/src/services/ResumeParser.ts`): Extracts text from PDF/DOC/DOCX/TXT and parses structured resume fields.
   - `ProfileService`: Manages user profiles, onboarding steps, education, and job preferences.
   - `JobDiscoveryService`: Normalizes LinkedIn job URLs and persists discovered postings.
   - `JobMatchingService`: Evaluates job compatibility using configurable weights and `AIModelProvider`.
   - `DailyLimitService`: Computes local midnight-to-midnight quotas and asserts remaining capacity.
   - `ApplicationService`: Coordinates atomic submission, status updates, and response records.
   - `NotificationService`: Respects user notification preferences across 9 event types.
   - `SamboAgentService` & `AgentContextBuilder`: Retrieves grounded context and orchestrates AI Q&A.
   - `LinkedInIntegrationService`: Manages Chrome extension connection state and sync timestamps.

2. **Open/Closed Principle (OCP)**
   - Version 1 supports LinkedIn (`LinkedInPlatformProvider`) and NVIDIA Nemotron (`NemotronEdgeProvider`).
   - Adding new job boards or AI models requires implementing `JobPlatformProvider` or `AIModelProvider` from `@jobs1111/shared-types` without modifying business services.

3. **Liskov Substitution Principle (LSP)**
   - `NemotronEdgeProvider` and `LocalHeuristicAIProvider` both implement `AIModelProvider` and are interchangeable across `SamboAgentService`, `JobMatchingService`, and `ResumeParser`.
   - `Supabase*Repository` and `Local*Repository` implement identical repository contracts.

4. **Interface Segregation Principle (ISP)**
   - Separate focused interfaces: `IProfileRepository`, `IResumeRepository`, `IJobRepository`, `IApplicationRepository`, `IDailyLimitRepository`, `IAgentRepository`, `INotificationRepository`, `IExtensionRepository`.

5. **Dependency Inversion Principle (DIP)**
   - High-level services (`SamboAgentService`, `JobMatchingService`, `ApplicationService`) depend exclusively on interfaces in `@jobs1111/shared-types`, wired in `apps/web/src/services/container.ts`.

## LinkedIn & Browser Compliance Policy

- The `Sambo` Chrome Extension (Manifest V3) operates strictly on user-authorized LinkedIn Jobs pages (`https://www.linkedin.com/jobs/*`).
- It **never** reads or stores LinkedIn passwords, cookies, or session tokens.
- It **never** bypasses CAPTCHAs, anti-bot checks, or auth walls; if a page is gated or unsupported, extraction stops immediately and notifies the user.

## Hybrid Autonomous Submission Architecture (Modes A / B / C)

1. **SubmissionPolicyEngine (`apps/web/src/services/SubmissionPolicyEngine.ts`)**:
   - Evaluates `platform`, `integrationType`, `permissionStatus`, `authenticationStatus`, `submissionRestrictions`, `requireUserConfirmation`, and `captchaOrChallengeDetected`.
   - Returns strictly `API_SUBMISSION_ALLOWED`, `EMAIL_APPROVAL_REQUIRED`, `BROWSER_ASSISTED_ONLY`, `MANUAL_HANDOFF_REQUIRED`, or `BLOCKED`.
   - Enforces an invariant preventing AI prompts or router calls from overriding a `BLOCKED` decision.
2. **SubmissionRouter (`apps/web/src/services/SubmissionRouter.ts`)**:
   - **Mode A – Authorised ATS API (`ats/ATSConnectors.ts` + `supabase/functions/ats-dispatch`)**: Greenhouse, Lever, and Ashby connectors discover published job boards and submit strictly through server-side secrets when explicit submission credentials and permission exist.
   - **Mode B – Approved Email Application (`EmailApplicationService.ts` + `supabase/functions/gmail-dispatch`)**: Drafts personalized cover-letter emails with the candidate's PDF resume attached by default, sending via Gmail OAuth only after explicit Approval Center confirmation.
   - **Mode C – Browser-Assisted Application (`apps/extension`)**: Prepares application packets and assists with visible LinkedIn form fields in the user's logged-in Chrome tab while requiring user review and confirmation before final submission.
3. **Approval Center (`apps/web/src/pages/ApprovalCenterPage.tsx`) & Immutable Audit Trail**:
   - Every prepared application records editable cover letters, screening answers, missing-field warnings, deterministic `contentHash` (binding approvals to exact resume, recipient, cover letter, screening answers, and method — invalidating prior approvals on material edit), and all 12 unified pipeline statuses (`DISCOVERED` → `QUALIFIED` → `PREPARING` → `PENDING_APPROVAL` → `READY_TO_SUBMIT` → `SUBMITTING` → `SUBMITTED` / `FAILED` / `BLOCKED` / `MANUAL_HANDOFF` / `REJECTED` / `DUPLICATE`), backed by append-only `submission_audit_logs`.

## Unified Multi-Portal Agent Architecture (LinkedIn + Naukri)

1. **`PortalAgent` Contract & `AgentOrchestrator` (`apps/web/src/agents/`)**:
   - Shared `PortalAgent` interface (`getCapabilities`, `getConnectionStatus`, `discoverJobs`, `extractJob`, `prepareApplication`, `getSubmissionRequirements`, `executePermittedAction`, `verifyApplication`).
   - `LinkedInAgent` wraps existing LinkedIn services without duplicating parsing, matching, approvals, or quota tracking.
   - `NaukriAgent` (`agents/naukri/*`) detects native vs external ATS redirects, prepares questionnaires via shared `ScreeningAnswerGenerator`, routes through versioned `SubmissionPolicyEngine`, stops cleanly with diagnostic events on CAPTCHA/login expiry/unsupported pages, and verifies applications from evidence.
2. **Cross-Portal Deduplication & Weighted Matching (`packages/shared-utils/`)**:
   - `detectDuplicateJob` checks same-portal external ID, canonical URL, normalized `(company, title, location)` canonical key, and description similarity across portals without merging distinct vacancies by title alone.
   - `DEFAULT_MATCH_WEIGHTS` allocates 30% Technical Skills, 20% Role Relevance, 15% Education, 10% Experience, 10% Location, 10% Employment Type, and 5% Salary Compatibility.
3. **Combined Daily Quota Reservation & Reconciliation**:
   - Maximum **20 verified submissions per local calendar day** across all portals combined.
   - `reserve_daily_quota_slot` (Migration `000007`) reserves capacity before external dispatch, releases slots on confirmed failure, holds `uncertain` slots without blind retry until manual/evidence reconciliation, and commits atomically upon verified submission.
