# ZIKR Documentation Index

## Start here

- [`README.md`](./README.md) — installation, development, deployment, and database migration rules.
- [`PROJECT_STATUS.md`](./PROJECT_STATUS.md) — current project status and verified checks.
- [`docs/engineering/ZIKR_REMEDIATION_ROADMAP.md`](./docs/engineering/ZIKR_REMEDIATION_ROADMAP.md) — canonical phased repair and development roadmap.
- [`docs/engineering/PHASE_CLOSURE_MATRIX.md`](./docs/engineering/PHASE_CLOSURE_MATRIX.md) — closure rules and acceptance evidence for every phase.
- [`docs/engineering/PHASE_0_BASELINE.md`](./docs/engineering/PHASE_0_BASELINE.md) — initial GitHub/runtime baseline and outstanding discrepancies.
- [`docs/engineering/WORKFLOW_INVENTORY_2026-12-23.md`](./docs/engineering/WORKFLOW_INVENTORY_2026-12-23.md) — complete GitHub Actions workflow-state census and first-pass scheduler inventory.
- [`docs/architecture/SYSTEM_DEPENDENCY_MAP.md`](./docs/architecture/SYSTEM_DEPENDENCY_MAP.md) — system dependency, source-of-truth, and ownership map.

## Operations

- [`DEPLOYMENT_CHECKLIST.md`](./DEPLOYMENT_CHECKLIST.md) — production deployment checklist.
- [`docs/TROUBLESHOOTING.md`](./docs/TROUBLESHOOTING.md) — common runtime and deployment issues.
- [`docs/OFFLINE_SUPPORT.md`](./docs/OFFLINE_SUPPORT.md) — offline/PWA behavior.
- [`docs/production-scheduling.md`](./docs/production-scheduling.md) — scheduler ownership and recovery jobs.
- [`docs/background-jobs.md`](./docs/background-jobs.md) — shared worker and production automation runbook.
- [`docs/VIDEO_PUBLISHING_GUIDE.md`](./docs/VIDEO_PUBLISHING_GUIDE.md) — canonical video generation and social publishing runbook.
- [`docs/film-attribution.md`](./docs/film-attribution.md) — film-to-scene attribution and sample-floor policy.

## Android releases

- [`docs/releases/1.1.14.md`](./docs/releases/1.1.14.md) — historical published Android release evidence. Check `RELEASE_STATUS.md` for the current published version.

## Authentication and data

- [`docs/AUTH_SYSTEM_GUIDE.md`](./docs/AUTH_SYSTEM_GUIDE.md) — Supabase authentication architecture.
- [`docs/ENABLE_GOOGLE_OAUTH.md`](./docs/ENABLE_GOOGLE_OAUTH.md) — Google OAuth setup.
- [`docs/DATABASE_SCHEMA_INDEX.md`](./docs/DATABASE_SCHEMA_INDEX.md) — schema reference.
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — application architecture; dated host/deployment references must be reconciled against current runtime.
- [`docs/environment-variables.md`](./docs/environment-variables.md) — environment variable reference.

## Canonical source rules

- Deployable SQL migrations live only in [`supabase/migrations/`](./supabase/migrations/).
- [`supabase/migrations_archive/`](./supabase/migrations_archive/) is historical and must not be applied.
- Historical Drizzle migration records may remain inside `supabase/migrations/` because they are part of database history; there is no active Drizzle runtime or schema-migration path.
- Use `pnpm verify` and `pnpm build` before release, in addition to all release-specific and production verification gates.

This index is a navigation aid, not evidence that any linked phase, migration, or production operation is complete. Phase closure evidence is recorded in the roadmap and closure matrix.
