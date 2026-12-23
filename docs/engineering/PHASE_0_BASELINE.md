# ZIKR — Phase 0 Repository Baseline

**Observed on:** 2026-12-23 (UTC)  
**Repository:** `zikrmediaofficial-Main/Zikr`  
**Default branch:** `main`  
**Baseline commit:** `be3f9987e022fe5aaaa018adca075414f16d74fa`  
**This document is an initial repository baseline, not a live health guarantee. Recheck external systems before any production operation.**

## Repository and Git state

- Repository metadata resolved to `zikrmediaofficial-Main/Zikr`; default branch is `main`.
- Repository size reported by GitHub metadata: 655,418 KB.
- The top commit returned by recent-commit search was `be3f9987e022fe5aaaa018adca075414f16d74fa`, the merge of PR #2001 (`fix(deploy): verify admin assets from downloaded artifact`), created 2026-12-23 17:05:48Z.
- Branch search showed `main`; a follow-up page returned no additional branches.
- Open-PR search returned zero open PRs at the time of inspection.
- The connected GitHub integration reports repository permissions: admin, maintain, push, pull, triage.
- The branch-protection endpoint returned 403 to the inspection integration. Therefore exact branch-protection/ruleset enforcement is **not verified** by this baseline.

## Live control-plane snapshot — 2026-12-23

### GitHub state after remediation PR #2023

- The initial inventory baseline commit remains `be3f9987e022fe5aaaa018adca075414f16d74fa`; it is a historical snapshot, not the current main head.
- PR [#2023](https://github.com/zikrmediaofficial-Main/Zikr/pull/2023) merged successfully as `c63d167338c08d91c80b173e3dba16f7107f02a9`. It adds explicit reviewed-main job guards to six production migration workflows and automated assertions for the guard contract. The repository reports `main.protected=true`; exact branch-protection rules remain unreadable to this integration (403).
- PR [#2003](https://github.com/zikrmediaofficial-Main/Zikr/pull/2003) merged as `7147943022bc2e397267270486c24146264ee20e`; the roadmap, baseline, inventory, dependency map, and closure matrix are in `main`. PR [#2024](https://github.com/zikrmediaofficial-Main/Zikr/pull/2024) merged as `49c08b704f3d9f34868563ae1c39b46a30cf8042` with seven production video/YouTube job guards. PR #2025 remains open for manual-operation and monitoring hardening; do not describe it as merged until its required checks pass.

### Deployed Cloudflare state verified through the Cloudflare API

Observed at 2026-12-23 20:28–20:29 UTC in account `c5e28f5162f5ab81b66d765d0f19047d`:

| Worker | Deployment ID | Created (UTC) | Observed live configuration |
|---|---|---|---|
| `zikr` | `edf0f072-cdb0-43bc-a5b4-bb251c5076ed` | 17:24:57 | Custom domain `zikrmediaofficial.dpdns.org`; deployed D1 `zikr-queue` bindings `DB` and `CACHE_DB`; assets binding. |
| `zikr-admin` | `0da15dac-611f-48ff-b0e8-5420e896e9f3` | 17:26:26 | Routes `/admin*` and `/api/admin*` on the canonical domain; assets binding. |
| `zikr-cron-trigger` | `81803120-b96d-460a-b979-c8121a1aad40` | 17:26:42 | Live Cron Trigger `*/5 * * * *`; Workers.dev enabled. |
| `zikr-queue-gateway` | `b842cf4b-6213-46ca-93a9-852a0e643c10` | 17:26:45 | D1 binding `DB` points to `zikr-queue`; Workers.dev enabled. |

All four Workers were returned by the account's live script inventory and their architecture records showed 100% traffic on the listed deployment version at observation time. This is a provider-side configuration snapshot, not an end-to-end request or queue correctness test. The deployed Cron Trigger confirms the dispatch Worker is scheduled every five minutes; workflow-level target cadences and fallback behavior remain separately documented under issue #2006.

### Production workflow guard review — 44/44 files screened

A source-level scan was completed for every one of the 44 workflows whose inventory row declares `environment: production`. It recorded top-level job names, main-ref guard presence, environment values, secret names referenced, and concurrency declaration. This scan is not a substitute for a complete review of every step's effective token permissions, path filters, external API effects, or provider-side success.

- The five manual migration workflows lacking explicit main guards were remediated by merged PR #2023 (together with `apply-corpus-narrative-migrations.yml` in the related migration guard change).
- Seven additional video/YouTube production jobs are covered by open PR #2024; keep them pending until merge and post-merge checks.
- `pages-preview.yml` and `cloudinary-private-upload-smoke.yml` remain separate production-environment exceptions tracked by #2015 and #2020. Several high-risk manual operations outside the 44-file production-environment set are tracked in #2014 and #2016–#2018.
- Do not dispatch production workflows while closing this audit. Guard presence is source evidence, not proof that every provider-side operation is safe.

## CI evidence on baseline commit

The commit inspection returned these GitHub Actions push workflow runs as completed/successful:
- ZIKR CI Mirror
- ZIKR Quality Gate
- Android tag signing preflight

The combined commit statuses returned successful values for:
- `ci/github: android-release-draft`
- `ci/github: config-guard`
- `ci/github: application-build-docs`
- `ci/github: source-verify`

This is recorded evidence for the baseline SHA only. It does not certify current production runtime, provider credentials, or any subsequent commit.

## Toolchain and repository checks

`package.json` declares:
- Application version: `1.1.25`
- Next.js: `16.5.0`
- React: `^19.3.1`
- Node engine: `22.x`
- pnpm package manager: `pnpm@9.15.0`
- 151 scripts at the time of inspection.

The project already has extensive verification commands, including `verify:pr`, `verify`, test, lint, type-check, build, migration, security, admin, video, social, mobile, offline, SEO, performance, and cost checks. Phase work must reuse and validate existing checks before introducing equivalent new scripts.

The README describes the current runtime as Next.js 16/React 19, Supabase, Cloudflare deployment and Capacitor. Older/dated documents still contain Vercel deployment references. Resolve these against the current controlled release workflow and actual account/provider state; do not copy old values into new runtime configuration.

## Automation inventory

The `.github/workflows/` directory returned 124 YAML workflow files. Each of the 124 workflow state endpoints was queried individually on 2026-12-23: 123 returned `active` and one (`postdeploy-load-check.yml`) returned `disabled_manually`. The complete file/state census and first-pass category map are in `docs/engineering/WORKFLOW_INVENTORY_2026-12-23.md`. The state census is complete; a line-by-line review of every trigger, permission, environment, secret, concurrency rule, downstream reference, and last meaningful run remains to be completed before any workflow is disabled, deleted, or promoted to canonical ownership.

`workers/cron-trigger/index.mjs` dispatches scheduler watchdog, social publishing, site-content publishing, stall guard, video generation, video-publish scheduler, and site health against `main`. Several of those workflows also declare native GitHub schedules; this may be an intentional fallback design, not proof of duplicate work. The workflow/cron relationship and per-slot idempotency are tracked in [issue #2006](https://github.com/zikrmediaofficial-Main/Zikr/issues/2006). The only manually disabled workflow, `postdeploy-load-check.yml`, and its relationship with the in-job deploy load-check/rollback path are tracked in [issue #2005](https://github.com/zikrmediaofficial-Main/Zikr/issues/2005). No workflow state, schedule, or Cron Worker configuration was changed.

The repository operating rules say:
- `main` changes through an open PR.
- completed branches are removed after merge/close.
- merge and deployment are separate.
- deploy is manually authorized.
- production video/social queue ownership must not be duplicated.
- resource changes require before/after measurement.

## Deployment and runtime configuration observations

- `wrangler.jsonc` defines the public `zikr` Worker, assets configuration, host allow-list, and runtime bindings including D1/cache-related bindings.
- `wrangler.admin.jsonc` configures the admin Worker assets and public Supabase configuration; it does not show the same D1 bindings as the public Worker in the inspected file.
- `deploy-cloudflare.yml` documents a paired public/admin deployment and serializes the production mutation path; its push-to-main deploy trigger is intentionally absent. Production deploy is controlled by `release-finalization.yml`.
- `open-next.config.ts` uses a read-only static asset incremental cache. Publish freshness therefore depends on the documented version/cache invalidation paths, not on an assumed writable ISR cache.
- `supabase/config.toml` contains a Vercel `site_url` and Vercel callback entry while current application code and Worker configuration identify `https://zikrmediaofficial.dpdns.org` as the canonical production origin. This is a configuration/documentation mismatch to verify against live Supabase Auth settings before changing; the local TOML alone does not prove the live setting is wrong.

## Known discrepancies and questions carried forward

| ID | Observation | Required verification | Owner phase |
|---|---|---|---|
| P0-01 | Older docs `PROJECT_CONTROL.md`, `SOURCE_OF_TRUTH.md`, `ARCHITECTURE.md`, and dated CI docs describe Vercel/repository identities that differ from current runtime source and Workers workflows | Confirm current repository, Cloudflare zone/Workers, live domain, Supabase project, OAuth callback configuration; update canonical docs and label historical docs | 0–1 |
| P0-02 | Local Supabase Auth config includes Vercel URL while app's current production origin is Cloudflare/DNS hostname | Read live Supabase Auth URL configuration and provider OAuth callback lists; change only with a verified redirect test | 1–3 |
| P0-03 | 124 workflow files include different automation classes and experimental/throwaway names | Retrieve workflow state, triggers, references, run history, secrets/environment requirements, external dispatchers; classify before disabling/deleting | 0, 3 |
| P0-04 | Cloudflare Cron and native GitHub schedules overlap for some workflows; a sampled publish-slot pair ran sequentially, both reported `0 due`, with no dispatch row | Verify more time windows and stopped-scheduler behavior, and retain the documented fallback until evidence supports a change | 0, 3 |
| P0-05 | Public and admin Worker bindings differ | Map route usage and exact required bindings/secrets; validate least privilege and admin dependencies | 1, 4, 8 |
| P0-06 | Public Worker uses a static asset incremental cache with no-op writes/deletes | Verify publish invalidation, version bump, cache purge, and freshness behavior after publish without requiring an unrelated deploy | 4, 11 |
| P0-07 | Queue comments in Worker describe queue gateway/D1 ownership, while Supabase still stores related business and audit records | Define source of truth, writer, consumer, reconciliation, and operational recovery for each queue/entity | 2–4, 6–7 |
| P0-08 | Existing documentation includes old project/repository identifiers, deployment hosts, migration counts, and historical decisions | Classify current vs historical and avoid applying stale values | 0 |
| P0-09 | Branch protection/rulesets could not be read through the inspection endpoint, although the branch endpoint confirms `main.protected=true` | Verify exact required check names and enforcement settings through GitHub Settings or an integration with branch-protection administration/read scope | 0 |
| P0-10 | `postdeploy-load-check.yml` is `disabled_manually`, while `deploy-cloudflare.yml` still contains an in-job load check and rollback | Establish the disable reason and intended single/multi-check operating mode; test pinned dual-Worker rollback in non-production before changing state | 0–1 |
| P0-11 | Cloudflare Cron Worker dispatches several workflows that also declare native GitHub schedules | Correlate event-based runs, dedupe keys, concurrency, last-run and provider-side effects; determine primary/fallback ownership without assuming duplicates | 0, 3 |
| P0-12 | Dated `PAUSED_SCHEDULED_WORKFLOWS_2026-12-18.md` says all workflows were active, but current API state shows one manually disabled workflow | Keep dated record as historical and use the current workflow-state inventory for operating decisions | 0 |
| P0-13 | Supabase project is on the Free plan and its Data API returned HTTP 402 while the Postgres database remained `ACTIVE_HEALTHY` | Confirm usage/billing/egress cause for 402; restore REST read behavior without weakening access control | 2, 4 |
| P0-14 | Latest Supabase linter reports 7 SECURITY DEFINER views, 3 anon/authenticated-executable SECURITY DEFINER RPCs, 11 mutable search paths, 2 API-visible materialized views, and leaked-password protection disabled | Review each definition, grants, caller and data contract; fix via reviewed migrations and tests, not broad grant changes | 3 |
| P0-15 | Supabase local Auth config and older project docs still carry Vercel identity/callback references while current Worker/runtime uses Cloudflare hostname | Verify live Site URL and OAuth redirect settings, then reconcile local config and canonical docs | 0–3 |
| P0-16 | Scheduled `repo-health.yml` failed with `actionsRuns.map is not a function` | Correct the API response-shape handling and add malformed/empty/paginated response tests | 0, 3 |
| P0-17 | Supabase Production Health heartbeat writer failed because GitHub returned 404 for branch `ops/heartbeat` | Confirm intended heartbeat storage ref and repair/replace it with a tested least-privilege mechanism | 0, 3 |
| P0-18 | Publish stall guard can classify an intentionally YouTube-quota-deferred row as `publisher_stuck` even when the latest publish was recent | Add a test and distinguish deliberate deferral from a publisher hang without suppressing missed-slot detection | 0, 3, 7 |
| P0-19 | Current runners use Postgres while a D1 queue gateway and bindings remain; the dated flip runbook says no flip occurred | Reconcile queue ownership, per-table source of truth, D1 refresh direction, and current runbook before any switch | 0, 4, 6–8 |
| P0-20 | `apply-corpus-narrative-migrations.yml` can reach the production Supabase Management API without an explicit main-ref guard or protected `production` environment | Add main-only and protected-environment gates; test a non-main dispatch refusal before any future SQL run | 0, 2, 3 |
| P0-21 | Manual `deploy-netlify.yml` performs `deploy --prod` without main-only, protected environment, or exact-release authorization | Confirm whether this is an approved disaster-recovery path; guard or retire it before use | 0, 1 |
| P0-22 | `pages-preview.yml` checks out the dispatch ref and passes the production service-role key into a build without an explicit main-only guard | Restrict to reviewed main or use a dedicated scoped preview secret and prove no secret reaches public assets | 0, 1, 3 |
| P0-23 | `db-query.yml` sends caller-supplied SQL to production; first-token allowlist accepts `WITH` and `EXPLAIN`, and a separate `allow_write` input exists without protected environment/main-ref guard | Replace the first-word test with a true read-only transaction/allowlisted interface; guard production use and test data-modifying CTE, EXPLAIN ANALYZE, and multi-statement cases | 0, 2, 3 |
| P0-24 | Smoke-account and panel-reader provisioning workflows use the service-role key but lack explicit main-only and protected production-environment guards | Add protected ref/environment gates, validate actor/email, and align workflow step descriptions with script behavior | 0, 3 |
| P0-25 | `ops-purge-paths.yml` can invalidate live Worker and edge caches using production secrets without a protected environment or main-ref guard | Add authorization, bounded path validation, dry-run normalization, and burst-aware checks | 0, 1, 4, 11 |
| P0-26 | Five other manual Supabase migration workflows use production Management API credentials and protected environments but lack a main-ref guard | Enforce reviewed-main source for every production migration workflow; verify target project and cancellation safety | 0, 2, 3 |
| P0-27 | Enabled Cloudinary private-upload smoke workflow only triggers from a legacy branch that no longer exists, while holding production credentials | Retire it or replace the dead trigger with an authorized main-only/manual or scoped test workflow | 0, 1 |
| P0-28 | `enqueue-approved-video.yml` can write production social-queue rows from manual dispatch with `apply=true` and no explicit main-ref guard | Add reviewed-main gate, exact typed confirmation, approval/source-lock validation, and idempotency tests | 0, 4, 6–7 |
| P0-29 | `hf-video-provider-smoke.yml` can consume Hugging Face quota and upload generated media to production Cloudinary from a non-main dispatch ref | Restrict to reviewed main or dedicated test credentials, bind confirmation to provider choice, and verify private asset cleanup | 0, 6 |

The corresponding action items are tracked in [#2019](https://github.com/zikrmediaofficial-Main/Zikr/issues/2019), [#2020](https://github.com/zikrmediaofficial-Main/Zikr/issues/2020), [#2013](https://github.com/zikrmediaofficial-Main/Zikr/issues/2013), [#2014](https://github.com/zikrmediaofficial-Main/Zikr/issues/2014), [#2015](https://github.com/zikrmediaofficial-Main/Zikr/issues/2015), [#2016](https://github.com/zikrmediaofficial-Main/Zikr/issues/2016), [#2017](https://github.com/zikrmediaofficial-Main/Zikr/issues/2017), and [#2018](https://github.com/zikrmediaofficial-Main/Zikr/issues/2018). No production workflow was dispatched during this review.

## Additional operational checks and open issues

- Supabase project `zqtssvlvmkzeeyqghqfk` reported `ACTIVE_HEALTHY`, Postgres `17.11.0.018`, region `eu-west-2`; owning organization `Zikrofficial` reported plan `free`.
- At 2026-12-23 19:44:49Z, Supabase Edge API logs recorded the PR's exact anonymous REST request to `content_library` returning HTTP 402. Other anonymous and service-role REST requests in the same minute also returned 402. Read-only direct SQL was still available: all 15 English seed/library pairs were published, approved, and matched exactly. Track the Data API issue in [#2004](https://github.com/zikrmediaofficial-Main/Zikr/issues/2004).
- The current Supabase lint scan completed for security/performance/health and reported 7 SECURITY DEFINER views, 3 SECURITY DEFINER RPC functions executable by anon/authenticated, 11 mutable search paths, 2 API-visible materialized views, leaked-password protection disabled, and 2 RLS initplan warnings. The remediation plan is recorded in [#2008](https://github.com/zikrmediaofficial-Main/Zikr/issues/2008); no grants/policies/Auth settings were changed.
- Live Supabase Auth Site URL and OAuth redirects were not readable through the current provider integration; verify them with project settings before changing local config. Track this and stale provider identity docs in [#2007](https://github.com/zikrmediaofficial-Main/Zikr/issues/2007).
- GitHub's individual workflow API returned `active` for 123 workflows and `disabled_manually` for `postdeploy-load-check.yml`; no state-changing action was taken.
- Current Node runner workflows explicitly select Postgres for queue work, while the public Worker still contains a D1 gateway. The dated queue-backend flip runbook is stale/ambiguous relative to this current source; reconcile per-table ownership and mirror direction in [#2012](https://github.com/zikrmediaofficial-Main/Zikr/issues/2012).
- The main scheduler ownership questions are recorded in issues [#2005](https://github.com/zikrmediaofficial-Main/Zikr/issues/2005) and [#2006](https://github.com/zikrmediaofficial-Main/Zikr/issues/2006). The full static trigger/job matrix is complete for all 124 workflows; per-job guard, permission, secret, and external-reference review remains open for production-sensitive workflows. A run-level comparison in the workflow inventory found two nearby publish-slot scheduler evaluations, both reporting `0 due`, with no dispatch ledger row; database unique indexes protect one dispatch and one generation request per slot/day. This proves redundant evaluation in that window, not duplicate generation.
- Two independent monitor failures were separated from the Supabase 402 incident: `repo-health.yml` failed because `actionsRuns.map is not a function` ([#2009](https://github.com/zikrmediaofficial-Main/Zikr/issues/2009)); the Supabase health heartbeat writer failed because branch `ops/heartbeat` returned 404 ([#2010](https://github.com/zikrmediaofficial-Main/Zikr/issues/2010)).
- During PR #2003, the report-only Live Database check failed because Supabase REST returned HTTP 402. Supabase edge logs captured the exact `content_library` request returning 402. An independent read-only SQL comparison verified that all 15 mirrored English article bodies were published, approved, and character-for-character equal to the source seeds. The Data API availability problem is tracked in [issue #2004](https://github.com/zikrmediaofficial-Main/Zikr/issues/2004); this is an external runtime defect, not an article-body mismatch.

## Explicit non-actions during Phase 0

This inventory did not:
- modify Supabase schema, migration history, data, Auth settings, or schedules;
- change Cloudflare Worker configuration, bindings, secrets, routes, or deployment;
- enable, disable, delete, or dispatch any scheduled workflow;
- delete repository branches or files;
- rotate credentials or modify OAuth provider settings.

## Phase 0 closeout update — 2026-12-23  

- PR #2003 documentation and PRs #2023/#2024 production guard changes are merged.  
- PR #2025 is the remaining active guard bundle; its current Quality Gate must pass on its exact head before merge.  
- The Supabase live database report remains red because Data API requests return HTTP 402 `exceed_egress_quota`; direct SQL evidence shows the English article bodies match, but this does not restore the Data API.  
- Scheduler evidence: three `pg_cron` jobs were observed, two inactive and one active cleanup; CircleCI YAML has no schedule trigger and the English sync is manual. Project-level CircleCI schedules outside YAML still need owner-side inspection.  
- Queue evidence: Postgres has live queue rows while D1 has writable queue tables and mirror watermarks; the source-of-truth and conflict-resolution contract remains unresolved.  
- Security evidence: Supabase reports 7 critical `SECURITY DEFINER` views, 3 exposed `SECURITY DEFINER` functions, 11 mutable search paths, 2 exposed materialized views, and leaked-password protection disabled. These are Phase 3 remediation items, not changes performed during this inventory.  

## Phase 0 next actions

1. Complete the line-by-line trigger, permission, environment, reference, and run-history review for all 124 workflows. The complete state census is now recorded in `docs/engineering/WORKFLOW_INVENTORY_2026-12-23.md`.
2. Resolve issues #2005 and #2006 with evidence before changing any scheduler/Workflow state.
3. Reconcile canonical project/host/provider identity documentation against live provider settings.
4. Verify exact branch-protection required checks; `main` is confirmed protected, but the protection detail endpoint returned 403 to this integration.
5. Complete the dependency map including database tables, Workers, queues, providers, and user/admin/mobile consumers.
6. Complete the Phase 0 documentation PR, run its required checks, merge to `main`, and record the resulting SHA.
7. Mark Phase 0 closed only after merge and consistency verification; then begin Phase 1.
