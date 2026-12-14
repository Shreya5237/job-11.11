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
