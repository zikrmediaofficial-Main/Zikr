# ZIKR — Remediation and Development Roadmap

**Status:** proposed execution baseline; phases are not complete until their closure evidence is recorded.  
**Baseline commit reviewed:** `be3f9987e022fe5aaaa018adca075414f16d74fa`  
**Repository:** `zikrmediaofficial-Main/Zikr`  
**Target branch:** `main`

## Execution ledger — 2026-12-23

The checkmark is reserved for a phase whose work is complete, all applicable checks have passed, its PR is merged, and the resulting `main` plus required runtime evidence has been rechecked. A merge alone never earns a checkmark.

| Phase | Status | Closure evidence |
|---|---|---|
| 0 — Governance, inventory, baseline | IN PROGRESS — CLOSEOUT BLOCKED | Plan, baseline, inventory, and dependency map merged via PR #2003; migration guards merged via #2023; video/YouTube guards merged via #2024. PR #2025 adds the remaining manual-operation/monitoring controls and is awaiting a successful Quality Gate. Do not check this phase yet: Supabase Data API remains HTTP 402 (#2004), live Auth redirect settings and exact GitHub protection rules are not readable, D1/Postgres queue ownership still needs a reconciled provider snapshot (#2012), and production-workflow per-job permissions/references/run-history review plus external scheduler settings are not fully closed (#2006).
| 1 — Toolchain, build, deployment, release integrity | NOT STARTED | — |
| 2 — Schema, migration history, data integrity, recovery | NOT STARTED | — |
| 3 — Security, identity, authorization, schedulers | NOT STARTED | — |
| 4 — Runtime data access, D1, queues, cache, resilience | NOT STARTED | — |
| 5 — Canonical content and Islamic data quality | NOT STARTED | — |
| 6 — Video Studio and media production factory | NOT STARTED | — |
| 7 — Social publishing and platform insights | NOT STARTED | — |
| 8 — Admin console and operations | NOT STARTED | — |
| 9 — Public UX and accessibility | NOT STARTED | — |
| 10 — Mobile and offline | NOT STARTED | — |
| 11 — Performance, SEO, analytics, monetization | NOT STARTED | — |
| 12 — Integrated acceptance and controlled release | NOT STARTED | — |

**Current verified main at last read:** `49c08b704f3d9f34868563ae1c39b46a30cf8042` (PR #2024).  
**Merged execution PRs:** [#2003](https://github.com/zikrmediaofficial-Main/Zikr/pull/2003), [#2023](https://github.com/zikrmediaofficial-Main/Zikr/pull/2023), and [#2024](https://github.com/zikrmediaofficial-Main/Zikr/pull/2024).  
**Open execution PR:** [#2025](https://github.com/zikrmediaofficial-Main/Zikr/pull/2025) — manual production operations, monitoring and workflow hardening.  
**Do not close Phase 0 yet:** provider/API access limits, unresolved scheduler/queue ownership evidence, and incomplete per-job workflow review remain explicitly recorded. The checkmark stays reserved for a later verified closeout commit.

## Purpose

This roadmap sequences reliability repairs and product development so that each workstream includes all code, database, configuration, automation, security, documentation, and tests that it affects. It is not a promise that future regressions are impossible. It is a control that prevents known, unresolved dependencies from being carried silently into a later phase.

The roadmap supplements (and does not override) `AGENTS.md`, `docs/OPERATING_RULES.md`, `docs/ARCHITECTURE.md`, and the controlled release workflow. Where older documentation disagrees with current source or deployment evidence, resolve the disagreement and update the canonical document before changing production.

## Non-negotiable delivery rules

1. `main` is the sole production source of truth. All non-trivial work starts from the latest fetched `main` and lands through a pull request.
2. One branch and one accountable workstream per change. A branch is not complete until its PR is merged, the resulting `main` is rechecked, and the branch is removed.
3. Never merge a red or unverified change. Any exception must meet the evidence standard already documented in `AGENTS.md`; a failure touching the changed area is a hard stop.
4. Merging is not deployment. Production deployment is manual and requires the explicit release authorization required by `.github/workflows/release-finalization.yml`.
5. A migration file merged to GitHub is not proof that it ran in production. Verify the migration's actual effects and production schema.
6. No destructive production operation (schema drop, data deletion, bulk rewrite, storage cleanup, credential rotation, or queue reset) without a scoped impact review, verified backup/recovery route, dry run where applicable, and explicit authorization.
7. Do not create a second owner for a scheduler, queue, cache, API, or data source. Update the ownership contract and guard before changing ownership.
8. Evidence must test the behavior being claimed. A green workflow, a row in an internal ledger, or a 200 response alone is not sufficient proof of end-to-end behavior.
9. Every PR records its scope, affected files/services/tables, risk, tests, production impact, resource delta where applicable, recovery plan, and rollout/rollback procedure.
10. A phase closes only when its closure matrix is satisfied. Known defects are fixed or explicitly excluded with owner approval and a reason; they are not silently deferred.

## Phase sequence

### Phase 0 — Governance, inventory, and baseline

**Goal:** establish one reliable map of the repository, runtime surfaces, automation owners, dependencies, and open risks.

**Scope**
- Confirm repository identity, default branch, latest `main`, branch/PR inventory, and relevant CI evidence.
- Inventory top-level directories, canonical architecture docs, environment-variable names and use sites, database migration chain, Workers/bindings, scheduled automation, and verification scripts.
- Classify workflows as production, CI/gate, scheduled monitor, manual recovery, migration/maintenance, preview, experimental, or retired candidate.
- Reconcile current source and operating documentation; label dated/historical material as historical instead of treating it as current operating instruction.
- Build a dependency map and a phase closure ledger.
- Record permissions or access limitations that block verification; do not assume a read-only connection proves write access or branch-protection state.

**Primary paths:** `AGENTS.md`, `docs/OPERATING_RULES.md`, `docs/ARCHITECTURE.md`, `docs/SOURCE_OF_TRUTH.md`, `docs/PROJECT_CONTROL.md`, `docs/INDEX.md`, `DOCUMENTATION_INDEX.md`, `package.json`, `.env.example`, `.github/workflows/**`, `.circleci/**`, `supabase/**`, `wrangler*.jsonc`, `worker.ts`, `workers/**`, `src/**`, `scripts/**`.

**Exit:** baseline facts have sources and timestamps; contradictions are logged; every critical runtime surface has an owner; no unclassified automation or undocumented production mutation is introduced by this phase.

### Phase 1 — Toolchain, build, deployment, and release integrity

**Goal:** make builds reproducible and ensure the deployed Workers/assets match the exact approved commit.

**Scope**
- Pin and verify Node 22.x, pnpm 9.15.0, lockfile, Next.js/React/TypeScript compatibility.
- Review clean-install, generated build inputs, image variants, database inventory generation, content bundles, and build artifacts.
- Review Next.js, OpenNext, Worker asset layouts, public/admin artifact transfer, route bindings, domains, and environment contracts.
- Verify production release authorization, exact-main freshness, required CI statuses, deployment ordering, asset proof, post-deploy smoke, and rollback lock.
- Resolve conflicting legacy host/provider documentation only after verifying the actual production target and callback configuration.

**Primary paths:** `package.json`, `pnpm-lock.yaml`, `next.config.ts`, `open-next.config.ts`, `wrangler.jsonc`, `wrangler.admin.jsonc`, `worker.ts`, `.github/workflows/quality-gate.yml`, `ci-mirror.yml`, `deploy-cloudflare.yml`, `release-finalization.yml`, post-deploy workflows, deployment scripts and tests.

**Exit:** clean frozen install and build pass; both Worker artifacts and their assets are proven; release gates and rollback behavior are verified against a non-production proof where possible; production release remains manual.

### Phase 2 — Supabase schema, migration history, data integrity, and recovery

**Goal:** reconcile repository migrations with production without destroying data or falsifying migration history.

**Scope**
- Verify the exact Supabase project, connection, plan/usage restrictions, and REST/Data API health.
- Take and verify an appropriate backup/restore point before any production mutation.
- Compare production schema, extensions, policies, functions, triggers, indexes, and migration ledger with `supabase/migrations/`.
- Classify missing, duplicated, archived, future-dated, partial, or effect-unproven migrations.
- Reconcile history using the repository's guarded workflows and scripts; do not reset production history.
- Replay the canonical chain in an isolated database and validate schema contracts, application types, data relationships, and bounded backfills.
- Verify actual migration effects in production after any authorized application.

**Primary paths:** `supabase/config.toml`, `supabase/migrations/**`, `supabase/migrations_archive/**`, `supabase/rollbacks/**`, `scripts/validate-migrations.mjs`, `scripts/reconcile-supabase-migration-history.sh`, migration verification scripts, Supabase types, and migration workflows.

**Exit:** canonical chain is replayable; every production migration difference is reconciled or explicitly documented as unproven; backup restoration is demonstrated; production schema/data checks pass. No production migration is implied by a Git merge.

### Phase 3 — Security, identity, authorization, and schedulers

**Goal:** prove the data and control plane expose only intended operations.

**Scope**
- Audit RLS, grants, SECURITY DEFINER views/functions, mutable search paths, materialized views, service-role boundaries, and Auth configuration.
- Verify login/signup, OAuth callbacks, refresh/session handling, password protections, native auth, and secrets handling.
- Verify RBAC in UI, API, server actions, SQL policies, and Worker routes.
- Build one ownership map for scheduled jobs, Cloudflare Cron triggers, GitHub Actions schedules, CircleCI, Supabase pg_cron, and queue consumers.
- Test liveness, duplicate dispatch, idempotency, retries, stale jobs, time windows, and failure alert delivery.

**Primary paths:** Supabase migrations and functions; `src/lib/supabase/**`; `src/proxy.ts`; Auth and RBAC feature modules; `workers/cron-trigger/**`; scheduler scripts; GitHub and CircleCI workflow definitions; scheduler/security tests.

**Exit:** no unintended public grants or unprotected admin operations; account and role tests pass; each production job has exactly one documented owner plus any explicitly tested fallback; dispatch and queue semantics are idempotent.

### Phase 4 — Runtime data access, D1, queues, cache, and external service resilience

**Goal:** establish predictable read/write ownership and controlled behavior when a dependency fails.

**Scope**
- Map every table/entity to its source of truth, writer, reader, mirror, cache, retention policy, and repair process.
- Verify Supabase REST/Postgres behavior, status-specific error handling, timeouts, and circuit breakers.
- Verify D1 schemas, migrations, mirrors, queue gateway, queue ownership, and reconciliation between D1 and Postgres.
- Verify cache keys, version tokens, invalidation, TTL, stale-if-error behavior, and cache warming.
- Verify Cloudinary and other media/provider integrations, signed URLs, quotas, and fallback behavior.
- Ensure the public and admin Workers expose only the bindings and routes they actually need.

**Primary paths:** `worker.ts`, `wrangler*.jsonc`, `src/lib/cache/**`, `src/lib/supabase/**`, data-access services, D1 schema/migration scripts, queue gateway code, cache and resilience tests.

**Exit:** every important entity has a declared source of truth and an owner; mirror drift is detectable; fallback behavior is proven; retry and cache paths do not duplicate writes or misrepresent unavailable data as empty data.

### Phase 5 — Canonical content and Islamic data quality

**Goal:** ensure every content domain has an authoritative source, stable relationships, editorial controls, and correct public presentation.

**Scope**
- Quran text and verse identity; recitation and tafsir provenance.
- Hadith books, hadith text, numbering, source and grading/provenance.
- Adhkar, Dua, stories, Prophets, Companions, Scholars, Battles/Conquests, articles, library, lessons, and Kids content.
- Arabic/English parity, slugs, canonical IDs, duplicates, publication state, source references, rights, and editorial review.
- AI-assisted content validation and human review rules for religious material.
- Public list/detail/search/sitemap/offline contracts.

**Primary paths:** `src/features/**` for the listed domains, `content/**`, `public/quran/**`, content import/sync scripts, source/rights registers, relevant migrations, translations, and content integrity tests.

**Exit:** source and provenance are known for every published content type; integrity checks pass; Arabic/English and detail/list contracts are verified; unsupported or unverified material is not silently promoted.

### Phase 6 — Video Studio and media production factory

**Goal:** deliver a reliable end-to-end production pipeline from brief/source to reviewed, stored, publishable media.

**Scope**
- Studio information architecture, episode/project/series management, scripts, scenes, characters, voices, backgrounds, templates, aspect ratios, and platform profiles.
- Provider selection, AI text/visual generation, Arabic TTS, subtitles, music/rights, deterministic FFmpeg rendering, and provider fallback.
- Generation queue, concurrency, retries, cancellation, idempotency, cost/quota guards, and audit history.
- Cloudinary upload, media catalog, poster/thumbnail generation, asset fingerprints, retention, and orphan detection.
- Automated QA and manual approval gates, including child-directed safety restrictions and source locking.
- Admin Studio controls and public video listing/detail contracts.

**Primary paths:** `src/features/videos/**`, related Studio/admin modules, provider integrations, `scripts/**video**`, `scripts/**voice**`, video migrations, media/Cloudinary code, generation workflows, and Studio/video tests.

**Exit:** a representative video completes every stage with traceable inputs/outputs, passing QA, stored assets, reproducible state, and a recoverable failure path; no untested provider or media path is considered production-ready.

### Phase 7 — Social publishing, accounts, and analytics

**Goal:** safely connect official accounts and publish approved media with verifiable per-platform outcomes.

**Scope**
- OAuth connection, token storage/refresh, granted scopes, account identity, revocation, and readiness checks.
- Per-platform content variants, queue eligibility, scheduling, delivery ledger, retries, and remote IDs.
- Partial success/failure semantics; retry only failed targets; idempotency and duplicate prevention.
- Facebook, YouTube, and TikTok capabilities kept distinct according to their current API grants and approved product behavior.
- Insights sync, analytics freshness, attribution, and admin observability.

**Primary paths:** `src/features/social/**`, social admin modules, OAuth routes, queue schema/migrations, `publish-social.yml`, `sync-social-insights.yml`, social scheduler/trigger, and platform contract tests.

**Exit:** each enabled platform passes a controlled real-account test; delivery results reconcile with provider-side evidence; failed targets do not duplicate successful posts.

### Phase 8 — Admin control plane and operations

**Goal:** make all administrative pages actionable, permissioned, observable, and consistent with the real backend.

**Scope**
- Dashboard, navigation, pages, forms, tables, filters, settings, RBAC, MFA/step-up, audit logs.
- Content, Studio, media, social, queue, automation, user, release, health, environment, and backup controls.
- Admin API/server-action contracts and worker routing/bindings.
- Clear service health states, actionable errors, safe destructive-action confirmations, and audit trails.

**Primary paths:** admin routes under `src/app/**`, `src/features/admin/**`, admin API routes/server actions, RBAC/auth, admin Worker config, database policies, and admin architecture/API/governance tests.

**Exit:** every visible control has a tested operation or is explicitly marked unavailable; all roles are tested end-to-end; destructive actions are scoped, audited, and recoverable.

### Phase 9 — Public site experience and accessibility

**Goal:** verify the complete reader experience on every supported public route and language.

**Scope**
- Navigation/catalog, page templates, Arabic RTL and English LTR, responsive layouts, typography, contrast, accessibility, forms, empty/error/loading states.
- Search and discovery, favorites, profile, settings, audio/radio, Quran reader, prayer times, Qibla, adhkar, dua, stories, articles, and Kids experience.
- Correct behavior when data providers are slow or unavailable.
- Real browser testing for interactions; do not treat a non-hydrating sandbox as production evidence.

**Primary paths:** `src/app/**`, `src/components/**`, `src/features/**`, `src/lib/navigation/**`, `src/lib/i18n/**`, styles, route catalogs, and browser/route/accessibility tests.

**Exit:** all routes are classified and walked in both locales where applicable; key interactions pass in a real browser/build; accessibility and responsive defects in scope are closed.

### Phase 10 — Mobile and offline operation

**Goal:** make Android/iOS packaging and offline data consistent with the web application contracts.

**Scope**
- Capacitor configuration, native auth, Android/iOS permissions, app links, signing, release identity, and native builds.
- Offline pack creation, versioning, download, integrity, storage quota, eviction, and data lifecycle.
- Online/offline transitions and conflict-free synchronization.
- Audio, notifications, prayer reminders, navigation, and background behavior supported by platform capabilities.
- Device testing and signed release artifacts.

**Primary paths:** `android/**`, `ios/**`, `mobile/**`, Capacitor config, offline feature modules, pack scripts, native workflows, signing and release documentation.

**Exit:** reproducible native builds and verified signed artifacts; offline packages pass integrity tests; representative devices pass online/offline transition and recovery tests.

### Phase 11 — Performance, SEO, analytics, and monetization readiness

**Goal:** improve discoverability and cost efficiency without degrading the reader experience.

**Scope**
- Worker CPU, request volume, cache hit/miss, database queries/indexes, page payloads, image variants, media delivery, and provider costs.
- Sitemap/shards, video/detail URLs, canonical/hreflang, metadata, robots, structured data, indexability, Search Console.
- Analytics event correctness, privacy, consent, and reporting.
- AdSense readiness and editorial/content-quality compliance.
- Before/after resource measurements for any change that increases consumption.

**Primary paths:** `src/lib/seo/**`, `src/lib/site.ts`, sitemap routes, `src/app/robots.ts`, image/media loaders, analytics/privacy code, performance/cost scripts, and relevant deployment settings.

**Exit:** SEO contracts pass; representative pages and video detail pages are crawlable as intended; resource changes have before/after evidence; monetization checks pass without misleading or low-quality public content.

### Phase 12 — Integrated acceptance and controlled release

**Goal:** verify the complete product as one system and release only the approved commit.

**Scope**
- Run the full repository verification suite and any external integration tests that can be exercised safely.
- Run end-to-end scenarios across web, database, queue, Studio, social, admin, and mobile.
- Verify live deployment commit, public/admin assets, route smoke, health, scheduler, and error telemetry.
- Verify backup/restore evidence, release notes, known limitations, operations runbook, and rollback plan.
- Create the release tag only after the actual release checks pass and explicit release authorization is given.

**Exit:** all required gates pass on the exact intended commit; all critical workflows are verified by behavior; production serves that commit; release evidence is stored. No merge alone counts as release evidence.

## Cross-phase dependency order

`0 → 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11 → 12`

Some work may be prepared in parallel only when its contracts are stable and the dependency map explicitly permits it. Production migrations and releases remain gated by their own controls.

## Current starting point

The initial verified baseline and unresolved questions are maintained in `docs/engineering/PHASE_0_BASELINE.md`. The phase-by-phase closure criteria are in `docs/engineering/PHASE_CLOSURE_MATRIX.md`; the dependency relationships are in `docs/architecture/SYSTEM_DEPENDENCY_MAP.md`.

Do not mark a phase complete by editing this roadmap alone. Record proof in the closure ledger and link the merged PR, checks, and runtime evidence.
