# GitHub + Vercel + Supabase Sync Guide

This document describes the integration between the canonical GitHub repository and Supabase. Its Vercel half is historical: the Vercel project was deleted on 2026-12-09 and production now runs on Cloudflare Workers (`zikr` for the public site, `zikr-admin` for `/admin*` and `/api/admin*`) at `https://zikrmediaofficial.dpdns.org`. Read the Vercel steps below as background, not as instructions to follow; the origin values have been updated to the live host because a reader who copies a dead host gets a redirect that never arrives.

## Architecture

```
GitHub: zikrcontact-del/Zikr
        |
        +--> Cloudflare Workers: zikr (public) and zikr-admin (/admin*, /api/admin*)
        |      |
        |      +--> OpenNext build: pnpm install --frozen-lockfile, then pnpm build
        |      +--> Deploy: .github/workflows/deploy-cloudflare.yml
        |      +--> Canonical public origin: https://zikrmediaofficial.dpdns.org
        |
        +--> GitHub Actions
        |      +--> PR/main quality gate
        |      +--> controlled Cloudflare release + smoke verification
        |      +--> manual video dispatch
        |
        +--> CircleCI
        |      +--> application build/documentation
        |      +--> daily English content sync
        |      +--> Android release + Supabase/recovery operations
        |
        +--> Supabase
               +--> PostgreSQL / RLS
               +--> Auth
               +--> Storage
               +--> Edge Functions
               +--> pg_cron prayer scheduling

Mobile:
  Capacitor Android/iOS -> https://zikrmediaofficial.dpdns.org
```

## 1. GitHub and Vercel

The canonical repository is:

`zikrcontact-del/Zikr`

The canonical production branch is:

`main`

The linked Vercel project is:

`zikr`

Production deployment is expected to build from the connected GitHub repository.

## 2. Vercel environment

Required application variables:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public Supabase key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase service-role credential |
| `NEXT_PUBLIC_SITE_URL` | Locked canonical origin: `https://zikrmediaofficial.dpdns.org` |
| `AUTH_CALLBACK_URL` | Locked application callback: `https://zikrmediaofficial.dpdns.org/auth/callback` |

## 3. Supabase

The canonical database schema lives only under:

`supabase/migrations/`

The current application callback is:

`https://zikrmediaofficial.dpdns.org/auth/callback`

## 4. Database migrations

Use:

```bash
pnpm db:migrate-supabase
pnpm supabase:migrations:check
pnpm supabase:migrations:replay
```

Never reset production migration history just to reconcile a local branch or filename.

## 5. Verify configuration

Before promotion:

```bash
pnpm deploy:check
pnpm check
pnpm build
pnpm verify
```

## 6. Deployment flow

Push verified changes through the intended GitHub branch/PR process. Production deployment is controlled by `.github/workflows/release-finalization.yml`; preview/production evidence must follow the explicit release policy.

When an environment variable is changed in Vercel, a new deployment is required before the running application receives the updated value.

## 7. Runtime architecture

- `src/app/` — pages, layouts, API route handlers, and route-local server actions.
- `src/features/` — canonical domain services, components, hooks, types, data, and integrations.
- `src/components/` — shared UI and application shell.
- `src/lib/` — shared infrastructure only.
- `supabase/functions/` — Edge Functions.
- `scripts/` — verification/import/recovery tooling.
- `android/`, `ios/`, `mobile/` — native project and mobile metadata.
- `public/` — static/PWA/offline assets.

## 8. Verification after deployment

Verify the latest deployment is `READY`, points to the intended commit, and serves the canonical production origin.

Then smoke-check:

```text
/
/auth/login
/auth/register
/quran
/hadith
/dua
/prayer-times
/qibla
/search
/settings
/api/push/public-key
```

## 9. CI and background jobs

GitHub Actions is the sole production owner of video generation and social publishing:

- `.github/workflows/generate-ai-video.yml` — four-times-daily video generation plus manual dispatch.
- `.github/workflows/publish-social.yml` — 15-minute social publishing plus manual dispatch.

CircleCI is the application/Android build and documentation lane, plus English-content sync, Supabase gates, and release operations. CircleCI does not execute `scripts/run-background-jobs.ts` for production video/social work.

Supabase `pg_cron` owns the minute-level prayer notification worker.

## 10. Security

Never commit:

- Supabase service-role keys
- Google OAuth client secrets
- YouTube refresh tokens
- Facebook Page access tokens
- VAPID private keys
- Android signing keys
- iOS signing material

If a secret was exposed in Git history or logs, rotate it at the owning provider; deleting the current file is not sufficient.

## 11. Reading the database when the management API refuses

The Supabase management API can answer project metadata while still refusing SQL. On 2026-12-09 the token at `/v1/projects` returned 200, but `POST /v1/projects/<ref>/database/query` returned **403** with `{"message":"Missing required permission(s): database_read"}`. A 403 on that one endpoint is a scope problem on the token, not an outage, so do not treat project listing as proof that SQL works. For reads, use the Supabase REST API with the public anon key already committed in the app config (`https://<project-ref>.supabase.co/rest/v1/<table>`), which serves published rows under RLS; a service-role key is needed only for rows RLS hides. Reissue the token with `database_read` before relying on the management API for SQL again.
