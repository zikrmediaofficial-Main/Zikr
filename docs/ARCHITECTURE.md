# Zikr — Architecture Overview

ZIKR is an Islamic content and spiritual-tools platform built with Next.js App Router, TypeScript, Tailwind CSS, Supabase, and Capacitor.

This document describes the **current canonical architecture**. Historical audit/release material is kept under `docs/` and must not be treated as live architecture.

## Stack

- **Framework:** Next.js App Router + TypeScript + React
- **UI:** Tailwind CSS + shared components
- **Database/Auth/Storage:** Supabase (PostgreSQL, RLS, Storage, Auth, Edge Functions)
- **Database source of truth:** `supabase/migrations/`
- **Quran text source of truth:** `public/quran/mushaf-hafs.json` (Git-tracked Hafs/Uthmani snapshot, 6236 ayahs).
- **Package manager:** pnpm; `pnpm-lock.yaml` is the only lockfile
- **Mobile:** Capacitor with Android and iOS projects
- **Hosting:** Cloudflare Workers with OpenNext; Cloudflare Pages is preview-only
- **Automation:** Cloudflare Cron Trigger dispatches production workflows; GitHub Actions owns quality gates, controlled Cloudflare deployment, publishing and monitoring; CircleCI remains a build/Android artifact lane
- **Prayer scheduling:** Supabase `pg_cron` → `prayer-notification-worker`

## Canonical Directory Map

| Path | Purpose |
| --- | --- |
| `src/app/` | Next.js routes, pages, layouts, API routes, and route-local actions |
| `src/features/` | Canonical feature modules. Domain components, hooks, services, types, data, and integrations live here |
| `src/components/ui/` | Shared design-system primitives and reusable UI building blocks |
| `src/components/layout/` | Shared application shell and cross-feature layout integrations |
| `src/lib/` | Cross-cutting infrastructure only |
| `src/config/` | Application configuration |
| `src/types/` | Global TypeScript types |
| `public/` | Static assets, PWA files, icons, audio, and offline content |
| `supabase/migrations/` | Canonical migration chain used for fresh/replay validation and production changes |
| `supabase/migrations_archive/` | Historical/legacy migration copies; never treated as the active migration chain |
| `supabase/functions/` | Supabase Edge Functions |
| `scripts/` | Deterministic verification, maintenance, migration, content, and release tooling |
| `android/`, `ios/`, `mobile/` | Native projects and mobile build metadata |
| `.github/workflows/` | Active scheduled/dispatchable automation workflows |
| `.circleci/` | Secondary CI, release, and manual recovery configuration |
| `docs/` | Current operational documentation |

### Path ownership rules

The repository uses **feature-first imports** for domain code.

- Prefer `@/features/<feature>/...` for feature services, hooks, types, data, components, and integrations.
- `@/components/ui/*` and `@/components/layout/*` are shared application infrastructure.
- `@/lib/*` is reserved for cross-cutting infrastructure.
- Do not recreate domain services under `src/lib/services/`.
- Do not create a second domain hook layer under `src/hooks/`.
- Legacy compatibility bridges that have no live consumers are removed rather than retained as parallel implementations.

## Routes

The canonical route inventory is generated/validated by `scripts/verify-platform-routes.mjs`.

Major public areas include:

- Quran, Mushaf, Tafsir, reciters
- Hadith
- Adhkar and Dua
- Prophets, Companions, Scholars
- Stories, Articles, Videos, Poetry
- Battles and Conquests
- Prayer Times, Qibla, Tasbeeh, Wird, Zakat
- Kids content and games
- Radio and Tawasheeh
- Search and Spiritual AI
- Authentication, profile, favorites, settings
- Administrative control center and operational tools

## Supabase Layer

- **Server client:** `src/lib/supabase/server.ts`
- **Browser client:** `src/lib/supabase/client.ts`
- **Migrations:** only `supabase/migrations/` is canonical.
- **RLS:** all production public tables are expected to remain protected by RLS.
- **Security:** privileged functions and admin data must remain scoped and must not be exposed to public roles.
- **Generated data:** application types and verification scripts must reflect the live schema.

## Environment Variables

Deployment validation is handled by repository scripts. Important variables include:

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `AUTH_CALLBACK_URL`, and provider-specific server secrets.

Secrets must never be committed. Only placeholders belong in `.env.example`.

## Verification

The canonical verification chain includes:

```text
pnpm supabase:migrations:check
pnpm supabase:migrations:replay
pnpm routes:check
pnpm imports:check
pnpm project:check
pnpm mobile:check
pnpm offline:check
pnpm content:check
pnpm auth:check
pnpm native-social:check
pnpm adsense:check
pnpm search-console:check
pnpm check
pnpm lint
pnpm build
```

All changes must leave the repository buildable and must not introduce a second implementation path for an existing feature.

## Cloudflare Hosting and Automation

Cloudflare is the canonical web runtime and production edge. GitHub main is the source of application code; .github/workflows/deploy-cloudflare.yml is the only production deployment pipeline.

- zikr serves the public Next.js/OpenNext application on https://zikrmediaofficial.dpdns.org.
- zikr-admin serves the admin surface on the same hostname through /admin* and /api/admin* routes.
- zikr-cron-trigger is the primary dispatcher. Its Cloudflare Cron Trigger runs every five minutes and dispatches the repository's scheduled workflows.
- zikr-queue-gateway is the separately deployed, secret-gated D1 gateway used by external automation. It remains independent of the site deployment.
- zikr-static is the canonical Pages preview project. Pages is not the production source of the public application.
- zikr-staging-pages, the unbound KV namespace and empty unbound R2 bucket are retirement candidates, not resources to delete without a consumer check.

The detailed inventory, route overlaps, shared D1 binding policy, scheduler ownership, security baseline and retirement checks live in Cloudflare Source of Truth (CLOUDFLARE_SOURCE_OF_TRUTH.md). That is the one detailed registry; do not maintain a second inventory elsewhere.

### Video generation and social publishing

generate-ai-video.yml owns video generation and source/QA validation. Cloudflare cron is the primary time authority for the four daily slots; the remaining GitHub schedule is a temporary fallback pending sustained liveness evidence.

publish-social.yml owns external social publishing. Cloudflare cron is the primary scheduler; the existing bounded GitHub schedule is a temporary fallback. Manual dispatch remains the recovery path. Do not add another primary scheduler.

publish-site-content.yml, publish-stall-guard.yml, video-publish-scheduler.yml and site-health.yml are also dispatched by the Cloudflare scheduler. Any GitHub schedule retained in those workflows is a fallback, not another primary scheduler.

### CircleCI

CircleCI remains a build/documentation and Android/recovery lane. It does not deploy the canonical public web Worker and does not own production video/social scheduling.

### Supabase

Supabase PostgreSQL remains the application relational source of truth and Auth provider. Supabase pg_cron remains the authoritative scheduler for minute-level prayer notifications; that workload is separate from Cloudflare's repository-workflow dispatcher.

## Known Operational Boundaries

- Cloudflare deployment success and application-code correctness are separate checks.
- External provider credentials (for example social publishing tokens) are runtime configuration, not source-code constants.
- Supabase performance advisories about unused indexes are informational and require workload evidence before destructive index removal.
- Do not add duplicate schedulers for the video or social queues. GitHub Actions is the sole scheduler/worker owner for those queues; CircleCI is not a fallback execution path for production video or social work.
