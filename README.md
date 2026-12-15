# jobs$11:11 — AI-Powered Job Application Assistant

**Tagline:** *jobs$11:11 — One profile. One AI agent. A smarter job search.*

`jobs$11:11` is a modular, SOLID-architected SaaS platform built for Computer Science and Engineering (CSE) students, fresh graduates, and early-career software professionals. It pairs a React + TypeScript web application with **Sambo** (an AI agent powered by **NVIDIA Nemotron**), a **Supabase** PostgreSQL backend with Row Level Security (RLS) and atomic application rate limiting, and a **Manifest V3 Chrome Extension** for user-authorized LinkedIn workflows.

---

## Key Features

- **Conversational AI Onboarding (Sambo):** 10-step chatbot first screen with resume upload & extraction review (PDF, DOC, DOCX, TXT), CSE role categories, employment types, experience level, locations, salary expectations, LinkedIn connection guide, and resumable progress.
- **NVIDIA Nemotron Intelligence (Server-Side):** Structured resume extraction, job description requirement extraction, semantic job compatibility scoring (0–100), and database-grounded conversational Q&A via Supabase Edge Functions (`NVIDIA_API_KEY` never leaves the server).
- **Atomic 20/Day Midnight-to-Midnight Limit:** Enforced in PostgreSQL via `submit_job_application_atomic` using `pg_advisory_xact_lock`, row-level `FOR UPDATE` locking, local calendar date calculation in the user's timezone (default `Asia/Kolkata`), and duplicate application prevention.
- **Manifest V3 Chrome Extension (`Sambo`):** Reads visible, user-authorized LinkedIn Jobs pages, displays today's activity and connection status, and syncs discovered jobs to Supabase without scraping, CAPTCHA bypassing, or credential/cookie storage.
- **Dashboard & Tracking:** Real database-backed KPIs, daily progress bar, searchable/filterable applications table, activity timeline, response tracking distinguishing `Verified LinkedIn` vs `User Entered` updates, notification center, and privacy controls (JSON export & account deletion).

---

## Monorepo Structure

```text
jobs-11-11/ (workspace root)
├── apps/
│   ├── web/                # React + Vite + TypeScript + Tailwind + TanStack Query
│   └── extension/          # Chrome Extension Manifest V3 + TypeScript + React
├── packages/
│   ├── shared-types/       # Domain models, constants, SOLID provider & repository interfaces
│   ├── shared-utils/       # Timezone midnight reset, weighted scoring engine, errors, retry
│   └── validation/         # Zod schemas for API boundaries & AI structured JSON
├── supabase/
│   ├── migrations/         # PostgreSQL tables, RLS policies, private storage, atomic RPCs
│   ├── functions/          # Edge Functions (analyze-resume, evaluate-job, sambo-chat, extension-sync, delete-account)
│   └── seed.sql
├── tests/
│   ├── unit/               # Resume parser & job matching tests
│   ├── integration/        # Daily limit boundaries (0/1/19/20/21, midnight, concurrency, timezones) & Sambo tests
│   └── e2e/                # Playwright end-to-end tests
├── docs/
│   ├── ARCHITECTURE.md
│   └── ENVIRONMENT.md
├── .env.example
└── package.json
```

---

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `apps/web/.env` (for Vite public variables) and configure Supabase Edge Function secrets for `NVIDIA_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY`. See [docs/ENVIRONMENT.md](./docs/ENVIRONMENT.md).

3. **Apply Supabase Migrations & Edge Functions:**
   Run the SQL migrations in `supabase/migrations/` in order (`000001` through `20261215000007_unified_linkedin_naukri.sql`) and deploy `supabase/functions/*`.

4. **Run the Web App:**
   ```bash
   npm run dev
   ```
   *(If Supabase env vars are not configured yet, the app boots in **Local Sandbox Mode** with empty initial state and full local persistence so you can inspect and test every workflow safely.)*

5. **Build the Chrome Extension:**
   ```bash
   npm run build:extension
   ```
   Load `apps/extension/dist` via Chrome `chrome://extensions` -> **Load unpacked**.

6. **Run Tests:**
   ```bash
   npm run typecheck
   npm test
   npm run test:e2e
   ```
