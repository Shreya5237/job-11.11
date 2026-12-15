# Environment Variables & Secrets Guide

> **Security Policy:** Never commit `.env` files, and never expose `NVIDIA_API_KEY` or `SUPABASE_SERVICE_ROLE_KEY` in `VITE_*` variables or Chrome extension bundles.

## Public Client Variables (`apps/web/.env` and `apps/extension/.env`)

| Variable | Required | Description |
|---|---|---|
| `VITE_APP_NAME` | No | Defaults to `jobs$11:11` |
| `VITE_SUPABASE_URL` | For cloud mode | Your Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | For cloud mode | Supabase anonymous/public key (protected by RLS) |
| `VITE_DEFAULT_TIMEZONE` | No | Default IANA timezone (`Asia/Kolkata`) |
| `VITE_DAILY_APPLICATION_LIMIT` | No | Defaults to `20` (backend PostgreSQL RPC enforces max 20) |
| `VITE_EXTENSION_WEB_APP_URL` | For extension | URL of the jobs$11:11 web app |
| `VITE_EXTENSION_SUPABASE_URL` | For extension | Supabase project URL |
| `VITE_EXTENSION_SUPABASE_ANON_KEY` | For extension | Supabase anon key |

## Server-Side Secrets (Supabase Edge Functions)

Set these via Supabase CLI (`supabase secrets set ...`) or Supabase Dashboard -> Edge Functions -> Secrets:

| Secret | Required | Description |
|---|---|---|
| `NVIDIA_API_KEY` | Yes (for live AI) | NVIDIA NIM API key (`nvapi-...`) |
| `NVIDIA_NIM_BASE_URL` | No | Defaults to `https://integrate.api.nvidia.com/v1` |
| `NVIDIA_MODEL_ID` | No | Defaults to `nvidia/nemotron-3.5-lightning-30b-a3b` |
| `NVIDIA_TIMEOUT_MS` | No | Request timeout in ms (defaults to `30000`) |
| `SUPABASE_SERVICE_ROLE_KEY` | For `delete-account` | Used server-side only to delete auth users & storage files |
| `GREENHOUSE_HARVEST_API_KEY` | Mode A ATS | Server-side Greenhouse API key for `ats-dispatch` |
| `LEVER_API_KEY` | Mode A ATS | Server-side Lever API key for `ats-dispatch` |
| `ASHBY_API_KEY` | Mode A ATS | Server-side Ashby API key for `ats-dispatch` |
| `GMAIL_OAUTH_CLIENT_ID` | Mode B Email | Server-side Google OAuth client ID for `gmail-dispatch` |
| `GMAIL_OAUTH_CLIENT_SECRET` | Mode B Email | Server-side Google OAuth client secret for `gmail-dispatch` |
| `GMAIL_OAUTH_REFRESH_TOKEN` | Mode B Email | Server-side Google OAuth refresh token for `gmail-dispatch` |
