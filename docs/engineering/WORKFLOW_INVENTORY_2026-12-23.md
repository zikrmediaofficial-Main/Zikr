# ZIKR — GitHub Actions Workflow Inventory

**Observed:** 2026-12-23  
**Repository:** `zikrmediaofficial-Main/Zikr`  
**Directory entries:** 124 workflow files  
**Provider state read:** 123 `active`, 1 `disabled_manually`

## How to read this inventory

- State is the GitHub Actions workflow state returned by the workflow API at the time of this audit. `active` means enabled, not that a schedule ran, that credentials work, or that its behavior is safe.
- The file name is not enough to establish ownership. Trigger, job conditions, secrets/environment scope, permissions, concurrency, external dispatchers, recent run behavior, and provider-side effects must be read before a workflow is changed.
- Categories inferred from names are provisional. This is a full file/state census and a first-pass category map, not yet a line-by-line approval of all 124 definitions.
- A workflow with `throwaway` or `preview` in its name is not automatically disposable. Several are enabled and manual-only; confirm references and run evidence before disabling or deleting.
- Workflow schedules are expressed in UTC. Do not infer effective cadence from the YAML schedule alone where Cloudflare Cron, CircleCI, Supabase pg_cron, `workflow_run`, or external dispatchers also start the work.

## State summary

| State | Count | Interpretation |
|---|---:|---|
| `active` | 123 | Enabled in GitHub Actions |
| `disabled_manually` | 1 | Manually disabled; reason and current intended mode need confirmation |
| **Total** | **124** | All files returned by the `.github/workflows/` directory listing |

The only manually disabled workflow found by reading the state endpoint for every listed file is:

| Workflow | ID | State | Required decision |
|---|---:|---|---|
| `postdeploy-load-check.yml` | `455987028` | `disabled_manually` | Keep disabled until its relationship with the in-job load check and paired rollback is proven. See issue [#2005](https://github.com/zikrmediaofficial-Main/Zikr/issues/2005). |

## First-pass functional classification

| Class | Examples | Operating rule |
|---|---|---|
| Source/quality gates | `quality-gate.yml`, `branch-push-lint.yml`, `ci-mirror.yml`, `circleci-config-validation.yml` | Must produce meaningful, non-skipped results on their intended events. |
| Controlled deployment/release | `deploy-cloudflare.yml`, `release-finalization.yml`, `verify-deployed-commit.yml`, `deploy-serving-version.yml` | Production mutation is authorized separately; merge is not deployment. |
| Database/migration | `apply-*.yml`, `reconcile-supabase-migration-history.yml`, `migration-coverage-full-sweep.yml`, `supabase-production-health.yml` | Treat as production-sensitive. Read inputs, target project guards, and SQL effects before dispatch. |
| Video/Studio/media | `generate-ai-video.yml`, `generate-written-content.yml`, `audit-video-media.yml`, `enqueue-approved-video.yml`, `upload-episode-film.yml`, retention and provider-smoke workflows | Respect the single generation owner, QA contracts, media provenance, retention, and cost gates. |
| Social publishing/insights | `publish-social.yml`, `sync-social-insights.yml`, `publish-site-content.yml`, `publish-stall-guard.yml` | Publishing is an external side effect; verify provider responses, per-platform idempotency, and scheduler ownership. |
| Scheduling/liveness/health | `scheduler-watchdog.yml`, `cron-worker-liveness.yml`, `site-health.yml`, `heartbeat-watchdog.yml`, `workers-quota-alert.yml` | Confirm the monitor can detect the failure of the scheduler it watches. |
| Content/data maintenance | English sync, Quran/Tafsir sync, article catalogue refresh, link-related content, recitation timing, content publishing and repair workflows | Validate source, bounds, publication state, and write budget. |
| Mobile/release | Android build/signing/preflight/release-asset workflows | Preserve key/signature verification and exact tag/version provenance. |
| Preview/diagnostic/manual operations | Preview workers, dead-database route walks, contrast sweeps, DB diagnostics, Cloudinary cleanup plans, smoke-account setup | Manual or preview does not mean harmless; production permissions and delete/write behavior still require review. |
| Experimental/throwaway-named | `annotation-proof-throwaway.yml`, `d1-snapshot-throwaway.yml`, `unpublish-empty-videos-throwaway.yml`, `videos-refusal-probe-throwaway.yml` | All were enabled at audit time. Do not delete based on name; inspect trigger, last run, references, and intended retention. |

## Primary scheduler topology observed

`workers/cron-trigger/index.mjs` dispatches the following GitHub workflows on `main`, adding `dispatch_origin=cron-worker`:

| Target workflow | Cloudflare trigger cadence | GitHub YAML trigger observed | First-pass interpretation |
|---|---|---|---|
| `scheduler-watchdog.yml` | Every 15 minutes | Schedule: `7,22,37,52 * * * *`; workflow_dispatch | Potential fallback/overlap; correlate event runs and watchdog idempotency. |
| `publish-social.yml` | Every 15 minutes | workflow_run, workflow_dispatch; no native schedule found | Cloudflare Worker is a recurring dispatcher; provider-side duplication must still be tested. |
| `publish-site-content.yml` | Every 10 minutes | workflow_dispatch | Cloudflare Worker is the recurring dispatcher. |
| `publish-stall-guard.yml` | Hourly | workflow_dispatch | Cloudflare Worker is the recurring dispatcher. |
| `generate-ai-video.yml` | Slots at 03:17, 09:17, 15:17, 21:17 UTC | Native schedule observed: `17 3 * * *`; workflow_dispatch | 03:17 overlaps native schedule; later slots are Worker-dispatched. Verify dedupe for the overlap. |
| `video-publish-scheduler.yml` | Every 10 minutes | Native schedule observed: `7 * * * *`; workflow_dispatch | Potential fallback/overlap; prove a single publish per slot. |
| `site-health.yml` | Every 15 minutes | Native schedule observed: `23 * * * *`; workflow_dispatch | Potential fallback/overlap; ensure health checks are bounded and do not create excessive load. |

This topology is not proof that duplicate work is occurring. The intended design may be a fallback for dropped GitHub schedule events. To close the issue, correlate recent runs by event, verify per-slot keys/concurrency, and inspect provider-side effects. Tracing must include Cloudflare Worker Cron configuration and its own last executions, GitHub run history, and the workload's idempotency implementation. See [issue #2006](https://github.com/zikrmediaofficial-Main/Zikr/issues/2006).

## Queue backend ownership observed in current workflow files

The current workflow definitions set `QUEUE_BACKEND=postgres` plus `SUPABASE_DB_URL` in the queue execution steps of:
- `generate-ai-video.yml`
- `publish-social.yml`
- `publish-site-content.yml`
- `publish-stall-guard.yml`

This confirms the Node runners use the Postgres adapter for these queue operations. It does not mean the D1 queue gateway has been removed: `worker.ts` still routes the internal queue endpoint, and `wrangler.jsonc` still has D1 bindings. The admin Worker does not expose the same direct binding list. The ownership and mirror direction remain to be reconciled per table; see [issue #2012](https://github.com/zikrmediaofficial-Main/Zikr/issues/2012). No backend flags, D1 bindings, refresh schedules, or queue rows were changed.

## Scheduler fallback evidence from production runs

The publish-slot scheduler is explicitly designed with two layers: Cloudflare Cron sends the frequent ten-minute primary dispatch, while the native GitHub `7 * * * *` schedule is documented as an hourly fallback if the Worker or its dispatch token is unavailable.

On 2026-12-23 the following two completed run records were inspected:
- Native schedule: run `51422430146`, event `schedule`, created `19:45:19Z`.
- Cloudflare-dispatched fallback/primary tick: run `51423431755`, event `workflow_dispatch`, created `19:50:25Z`, run title marked `cron-worker`.

The job logs show the two executions were serialized by the shared concurrency group and each evaluated the slots, reporting `0 due` at Cairo local times 21:46 and 21:51. A read-only query found no dispatch rows in the corresponding 19:35–20:00 UTC window. No generation workflow was dispatched by these two evaluations.

The live database confirms layered uniqueness:
- `video_publish_slot_dispatches_slot_id_slot_date_key` uniquely constrains `(slot_id, slot_date)`.
- `video_generation_requests_slot_day_unique` uniquely constrains `(publish_slot_id, Cairo day of created_at)` for rows with a slot ID.

This is evidence of two nearby scheduler evaluations, not duplicate generation or publication. The native schedule appeared later than its nominal minute, while the Worker continued its normal ten-minute tick. Keep the fallback until additional run windows and stopped-Worker behavior have been measured; do not remove it based on this single example. The evidence and remaining work are tracked in [issue #2006](https://github.com/zikrmediaofficial-Main/Zikr/issues/2006).

## Additional migration and Cloudinary smoke findings

The deeper source review added two more production-sensitive findings:
- Five manual migration workflows (`apply-hadith-index-migrations.yml`, `apply-library-search-migration.yml`, `apply-supabase-migration.yml`, `apply-tiktok-provider-migration.yml`, `apply-videos-public-read-policy.yml`) use `SUPABASE_ACCESS_TOKEN` and `environment: production`, but none has an explicit main-ref guard. The environment is a control, but the dispatched workflow source still comes from the selected ref. See [#2019](https://github.com/zikrmediaofficial-Main/Zikr/issues/2019).
- `cloudinary-private-upload-smoke.yml` is enabled but its only push trigger is tied to `fix/video-wan-adapter-20261128`, a branch that does not currently exist. It uses production Cloudinary credentials and uploads an MP4 fixture if triggered. Decide whether to retire it or move to an explicitly authorized main-only/manual test. See [#2020](https://github.com/zikrmediaofficial-Main/Zikr/issues/2020).

Neither finding caused a workflow dispatch during this audit; no migration or Cloudinary asset was applied/uploaded.

## Additional production-sensitive workflow guard findings

Three manual workflows warrant separate guard work before further dispatch:
- `apply-corpus-narrative-migrations.yml` targets the live Supabase project via Management API but has no explicit `github.ref == refs/heads/main` guard and no protected `production` environment. It remains undispatched; see [#2013](https://github.com/zikrmediaofficial-Main/Zikr/issues/2013).
- `deploy-netlify.yml` can run a `netlify deploy --prod` without an explicit main-only guard or protected production environment. Its role as a disaster-recovery fallback must be verified; see [#2014](https://github.com/zikrmediaofficial-Main/Zikr/issues/2014).
- `pages-preview.yml` is a manual Pages preview but checks out the dispatch ref and passes `SUPABASE_SERVICE_ROLE_KEY` into the build. It needs a main-only or dedicated scoped-preview guard and an artifact secret scan; see [#2015](https://github.com/zikrmediaofficial-Main/Zikr/issues/2015).

No migration, Netlify deployment, Pages deployment, or secret/configuration change was made during the review.

Additional high-risk manual operations identified during workflow review:
- `db-query.yml` sends caller-supplied SQL to production Management API. Its read-only gate checks only the first token and permits `WITH`/`EXPLAIN`; `allow_write` explicitly bypasses even that. It lacks a main-only guard and protected production environment. See [#2016](https://github.com/zikrmediaofficial-Main/Zikr/issues/2016).
- `db-reindex-hadiths-search.yml` and `db-vacuum-hadiths.yml` use the same Management API access for production maintenance without an explicit protected production environment or main-ref gate; include them in the review under #2016.
- `provision-smoke-account.yml` and `provision-panel-reader.yml` use the service-role key to create or role-assign exact configured accounts without a protected production environment or explicit main-ref guard. See [#2017](https://github.com/zikrmediaofficial-Main/Zikr/issues/2017). The smoke-account script only verifies `profiles.role=admin`; it does not grant admin, so the workflow's step title is misleading.
- `ops-purge-paths.yml` purges the live Worker and Cloudflare edge cache using production secrets without an explicit main-only/protected-environment guard. See [#2018](https://github.com/zikrmediaofficial-Main/Zikr/issues/2018).

No SQL, Auth provisioning, role assignment, or cache purge was executed during the review.

## Additional video queue/provider dispatch guard findings

- `enqueue-approved-video.yml` uses `environment: production`, a service-role key, and the Postgres queue backend. It defaults to dry-run but writes real queue rows when `apply=true`; it has no explicit `main` ref guard. See [#2021](https://github.com/zikrmediaofficial-Main/Zikr/issues/2021).
- `hf-video-provider-smoke.yml` uses the production environment, Hugging Face token, and production Cloudinary credentials. It consumes ZeroGPU allowance, generates WAN/LTX MP4s, and uploads successful files to the Cloudinary account. It has a boolean quota confirmation but no explicit `main` ref guard. See [#2022](https://github.com/zikrmediaofficial-Main/Zikr/issues/2022).

Neither workflow was dispatched during the audit; no queue row or media object was created.

## Publish stall guard classification finding

A production `publish-stall-guard.yml` run (#51413361375) at 2026-12-23 19:01:21Z failed because a queued row appeared overdue. The row itself carried an explicit `youtube-quota-cap` deferral reason stating that two uploads had already been consumed for the quota day and the item was intentionally deferred to the next day. The same report showed:
- one deferred queued row;
- last successful publish at 18:02:57Z (about one hour before the check);
- last publish slot at 18:00Z, before that publish;
- the overdue row still classified under `lateRows`.

The source currently gives any `lateRows.length > 0` priority as `publisher_stuck`, even when the row has an explicit deferral reason. This can produce a false/misleading stuck-publisher alert for intentional quota deferrals. It is not safe to silence the guard: the intended fix must retain detection when a deferred row crosses an actually unserved slot or exceeds the quota-day boundary, while keeping the deferral reason visible. Tracked in [issue #2011](https://github.com/zikrmediaofficial-Main/Zikr/issues/2011).

## Monitoring failures separated by root cause

Two failed scheduled monitors were inspected and are tracked independently:
- `repo-health.yml` run `51417099775` failed with `actionsRuns.map is not a function`, a GitHub API response-shape handling defect: [issue #2009](https://github.com/zikrmediaofficial-Main/Zikr/issues/2009).
- The `beat` job in Supabase Production Health run `51421676704` failed because the GitHub API returned 404 for branch `ops/heartbeat`: [issue #2010](https://github.com/zikrmediaofficial-Main/Zikr/issues/2010).

These failures are separate from Supabase Data API HTTP 402. The health job's own probes failed due `exceed_egress_quota` and are recorded in [issue #2004](https://github.com/zikrmediaofficial-Main/Zikr/issues/2004).

## Other notable state and documentation discrepancy

The file `docs/PAUSED_SCHEDULED_WORKFLOWS_2026-12-18.md` says every repository workflow was restored and active on 2026-12-18. The current API state read on 2026-12-23 shows that this no longer holds for `postdeploy-load-check.yml`. The dated incident record remains valid as historical evidence; it must not be used as a current state guarantee.

The source of `postdeploy-load-check.yml` says it runs after successful `deploy-cloudflare` events, pins the deployed public/admin Worker versions, performs a route burst check, and may roll both Workers back only after a qualifying pinned site failure. `deploy-cloudflare.yml` also still contains an in-job post-deploy load check and rollback path. Re-enabling the standalone workflow without understanding why it was disabled risks duplicated probes or overlapping rollback decisions. It remains disabled pending a documented owner decision and non-production proof. See [issue #2005](https://github.com/zikrmediaofficial-Main/Zikr/issues/2005).

## Complete per-file trigger, environment, and job inventory

All 124 workflow YAML files were fetched individually from `main` and their top-level event triggers, UTC cron declarations, presence of a `production` environment, and top-level job names were recorded. GitHub's individual workflow API returned 123 `active` and one `disabled_manually`. The `production environment` column means at least one job declares `environment: production`; it does not prove that every event executes that job or that the environment secrets are present.

This is a static source inventory. Job-level `if` conditions, path filters, permissions, secrets, concurrency, external dispatch callers, and the last meaningful execution must be read before a workflow is classified as safe to disable or change. A native cron listed here is not necessarily the primary scheduler when a separate dispatcher provides a fallback.

| Workflow | API state | Event triggers | UTC cron | Production environment | Jobs |
|---|---|---|---|---|---|
| `android-native-login-test.yml` | `active` | pull_request,push,workflow_dispatch | — | — | build-debug-apk |
| `android-release-signing-preflight.yml` | `active` | push,workflow_dispatch | — | — | preflight |
| `annotation-proof-throwaway.yml` | `active` | workflow_dispatch | — | — | throw |
| `app-version-agreement.yml` | `active` | schedule,workflow_dispatch | 20 6 * * * | — | agreement |
| `apply-corpus-narrative-migrations.yml` | `active` | workflow_dispatch | — | — | apply |
| `apply-hadith-index-migrations.yml` | `active` | workflow_dispatch | — | production | apply |
| `apply-library-search-migration.yml` | `active` | workflow_dispatch | — | production | apply |
| `apply-supabase-migration.yml` | `active` | workflow_dispatch | — | production | apply |
| `apply-tiktok-provider-migration.yml` | `active` | workflow_dispatch | — | production | apply |
| `apply-videos-public-read-policy.yml` | `active` | workflow_dispatch | — | production | apply |
| `audit-video-media.yml` | `active` | schedule,workflow_dispatch | 41 4 * * * | production | audit |
| `auto-publish-android-release.yml` | `active` | schedule,workflow_dispatch | */30 * * * * | — | auto-publish |
| `backfill-film-hash.yml` | `active` | workflow_dispatch,push | — | — | backfill |
| `backfill-legacy-video-qa.yml` | `active` | push,workflow_dispatch | — | production | backfill |
| `branch-push-lint.yml` | `active` | push,workflow_dispatch | — | — | verify-push |
| `build-android-release.yml` | `active` | workflow_dispatch | — | — | build |
| `build-without-database.yml` | `active` | workflow_dispatch | — | — | build |
| `cf-analytics.yml` | `active` | workflow_dispatch | — | — | query |
| `ci-mirror.yml` | `active` | push,pull_request,workflow_dispatch | — | — | config-guard,source-verify,application-build-docs,android-release-draft |
| `circleci-config-validation.yml` | `active` | pull_request,workflow_dispatch | — | — | validate |
| `cloudinary-private-upload-smoke.yml` | `active` | push | — | production | cloudinary-private-upload |
| `contrast-nightly.yml` | `active` | workflow_dispatch | — | — | baseline |
| `cron-worker-liveness.yml` | `active` | schedule,workflow_dispatch | 9,39 * * * * | — | liveness |
| `d1-snapshot-throwaway.yml` | `active` | workflow_dispatch | — | — | snapshot |
| `db-explain-companion-search.yml` | `active` | workflow_dispatch | — | — | explain |
| `db-hadiths-index-choice.yml` | `active` | workflow_dispatch | — | — | choose |
| `db-query.yml` | `active` | workflow_dispatch | — | — | query |
| `db-reindex-hadiths-search.yml` | `active` | workflow_dispatch | — | — | reindex |
| `db-vacuum-hadiths.yml` | `active` | workflow_dispatch | — | — | vacuum |
| `dead-database-route-walk.yml` | `active` | workflow_dispatch | — | — | walk |
| `delete-cloudinary-assets.yml` | `active` | workflow_dispatch | — | production | delete |
| `delete-cloudinary-orphans.yml` | `active` | workflow_dispatch | — | production | delete |
| `deploy-cloudflare.yml` | `active` | workflow_dispatch,workflow_call | — | — | freshness,gate,build,deploy,conclusion,budget |
| `deploy-netlify.yml` | `active` | workflow_dispatch | — | — | deploy |
| `deploy-serving-version.yml` | `active` | workflow_dispatch | — | — | serving |
| `deployed-contrast-schedule.yml` | `active` | schedule,workflow_dispatch | 17 */6 * * *;43 2 * * * | — | sweep,baseline |
| `dispatch-android-release-recovery.yml` | `active` | push,workflow_dispatch | — | — | dispatch |
| `english-content-sync.yml` | `active` | workflow_run,schedule,workflow_dispatch | 15 7 * * * | production | sync |
| `enqueue-approved-video.yml` | `active` | workflow_dispatch | — | production | enqueue |
| `error-rate-nightly.yml` | `active` | schedule,workflow_dispatch | 43 3 * * * | — | guard |
| `expand-held-articles.yml` | `active` | schedule,workflow_dispatch | 23 6 * * * | production | expand |
| `film-attribution-report.yml` | `active` | schedule,workflow_dispatch | 23 4 * * 1 | production | report |
| `free-tier-budget-daily.yml` | `active` | schedule,workflow_dispatch | 17 4 * * 1 | — | budget,beat |
| `generate-ai-video.yml` | `active` | schedule,workflow_dispatch | 17 3 * * * | production | alert-selftest,generate,caption-render-check |
| `generate-written-content.yml` | `active` | schedule,workflow_dispatch | 15 7,13,19 * * * | production | generate |
| `gpg-signing-test.yml` | `active` | workflow_dispatch | — | — | test-signing |
| `hadith-text-guard.yml` | `active` | schedule,workflow_dispatch | 23 3 * * 2 | — | hadith-text |
| `hady-seed-dry-run.yml` | `active` | workflow_dispatch | — | — | dry-run |
| `heartbeat-watchdog.yml` | `active` | schedule,workflow_dispatch | 23 5 * * * | — | watchdog,beat |
| `hf-video-provider-smoke.yml` | `active` | workflow_dispatch | — | production | provider-smoke |
| `hf-wan-extended-smoke.yml` | `active` | push,workflow_dispatch | — | — | wan-extended-smoke |
| `kids-content-empty-unpublish.yml` | `active` | workflow_dispatch | — | production | unpublish |
| `kids-level-catalog.yml` | `active` | pull_request,push,workflow_dispatch | — | — | check |
| `link-related-content.yml` | `active` | schedule,workflow_dispatch | 41 */6 * * * | production | link |
| `list-media-store.yml` | `active` | workflow_dispatch | — | production | list |
| `live-chrome-nightly.yml` | `active` | schedule,workflow_dispatch | 37 3 * * * | — | guard |
| `migration-coverage-full-sweep.yml` | `active` | schedule,workflow_dispatch | 0 3 * * * | — | sweep |
| `offline-pack-watch.yml` | `active` | schedule,workflow_dispatch | 23 4 * * * | — | pack-watch |
| `ops-purge-paths.yml` | `active` | workflow_dispatch | — | — | purge |
| `pages-preview.yml` | `active` | workflow_dispatch | — | production | preview |
| `plan-cloudinary-cleanup.yml` | `active` | workflow_dispatch | — | production | plan |
| `postdeploy-load-check.yml` | `disabled_manually` | workflow_run,workflow_dispatch | — | — | load-check,rollback |
| `prerender-guard-broken-build.yml` | `active` | schedule,workflow_dispatch,push | 17 4 * * 1 | — | broken |
| `preview-contrast.yml` | `active` | pull_request,workflow_dispatch | — | — | scope,instrument,contrast |
| `preview-worker-without-database.yml` | `active` | workflow_dispatch | — | — | preview |
| `production-build.yml` | `active` | workflow_dispatch | — | — | build |
| `promo-library-upload.yml` | `active` | workflow_dispatch | — | — | upload |
| `promo-render.yml` | `active` | workflow_dispatch | — | — | render |
| `provision-panel-reader.yml` | `active` | workflow_dispatch | — | — | provision |
| `provision-smoke-account.yml` | `active` | workflow_dispatch | — | — | provision |
| `publish-android-release-assets.yml` | `active` | push,workflow_dispatch | — | — | publish |
| `publish-site-content.yml` | `active` | workflow_dispatch | — | production | publish |
| `publish-social.yml` | `active` | workflow_run,workflow_dispatch | — | production | admit-trigger,publish |
| `publish-stall-guard.yml` | `active` | workflow_dispatch | — | production | recent,guard |
| `published-master-ratchet.yml` | `active` | schedule,workflow_dispatch | 23 5 * * * | production | ratchet |
| `quality-gate.yml` | `active` | pull_request,push,workflow_dispatch | — | — | verify,live-database,static-pages |
| `quran-tafsir-en-sync.yml` | `active` | schedule,workflow_dispatch | 40 4 * * * | production | sync |
| `ramadan-streams-nightly.yml` | `active` | schedule,workflow_dispatch | 23 3 * * * | — | streams |
| `rebuild-osm-chunk.yml` | `active` | workflow_dispatch | — | — | rebuild |
| `recitation-timings-nightly.yml` | `active` | workflow_dispatch | — | — | verify |
| `reconcile-cloudinary-catalog.yml` | `active` | workflow_dispatch | — | production | reconcile |
| `reconcile-supabase-migration-history.yml` | `active` | workflow_dispatch | — | — | reconcile |
| `refresh-article-catalogue.yml` | `active` | schedule,workflow_dispatch | 10 4 * * * | — | refresh |
| `refresh-offline-content.yml` | `active` | workflow_dispatch | — | production | refresh |
| `refresh-published-links.yml` | `active` | workflow_dispatch | — | production | refresh |
| `release-finalization.yml` | `active` | workflow_dispatch | — | — | release,deploy,verify |
| `repair-channel-links.yml` | `active` | workflow_dispatch | — | production | repair |
| `repair-quran-credit.yml` | `active` | workflow_dispatch | — | production | repair |
| `repair-recitation-declarations.yml` | `active` | workflow_dispatch | — | production | repair |
| `repo-health.yml` | `active` | schedule,workflow_dispatch | 23 */6 * * * | — | health |
| `resource-usage-daily.yml` | `active` | schedule,workflow_dispatch | 10 3 * * * | — | measure |
| `resource-usage-hourly.yml` | `active` | workflow_dispatch | — | — | measure |
| `rewrite-published-descriptions.yml` | `active` | workflow_dispatch | — | production | rewrite |
| `scheduler-watchdog.yml` | `active` | schedule,workflow_dispatch | 7,22,37,52 * * * * | — | watchdog |
| `screen-clip-library-text.yml` | `active` | schedule,workflow_dispatch | 20 */6 * * * | — | screen |
| `served-commit-check.yml` | `active` | schedule,workflow_dispatch | 27,57 * * * * | — | check |
| `served-commit-dispatch.yml` | `active` | schedule,workflow_dispatch | 17,47 * * * * | — | decide |
| `set-youtube-thumbnails.yml` | `active` | workflow_dispatch | — | production | covers |
| `sign-android-release-tag.yml` | `active` | push,workflow_dispatch | — | — | sign |
| `site-audio-orphan-retention.yml` | `active` | workflow_dispatch | — | production | cleanup |
| `site-health.yml` | `active` | schedule,workflow_dispatch | 23 * * * * | — | health |
| `staging-two-accounts.yml` | `active` | workflow_dispatch | — | — | run |
| `startup-lab.yml` | `active` | push,workflow_dispatch | — | — | lab |
| `static-freshness-nightly.yml` | `active` | schedule,workflow_dispatch | 23 4 * * * | — | freshness |
| `storage-retention.yml` | `active` | schedule,workflow_dispatch | 17 2 * * * | production | cleanup |
| `studio-seed-series.yml` | `active` | workflow_dispatch | — | — | seed |
| `supabase-org-usage.yml` | `active` | workflow_dispatch | — | — | read,logs |
| `supabase-production-health.yml` | `active` | push,schedule,workflow_run,workflow_dispatch | 23 4 * * 1;37 3 * * *;52 4 * * 1 | — | health,beat,content |
| `supabase-restore-seed-data.yml` | `active` | workflow_dispatch | — | production | restore-tafsir |
| `sync-social-insights.yml` | `active` | push,schedule,workflow_dispatch | 13 */6 * * * | production | sync |
| `unpublish-empty-videos-throwaway.yml` | `active` | workflow_dispatch | — | — | unpublish |
| `upload-episode-film.yml` | `active` | workflow_dispatch | — | — | upload |
| `upload-library-clip.yml` | `active` | workflow_dispatch | — | production | upload |
| `verify-deployed-commit.yml` | `active` | workflow_dispatch | — | — | verify |
| `verify-public-routes-dead-database.yml` | `active` | workflow_dispatch,schedule | 0 5 * * * | — | walk |
| `verse-reflections.yml` | `active` | workflow_dispatch | — | production | reflect |
| `video-master-retention.yml` | `active` | schedule,workflow_dispatch | 43 2 * * * | production | retention |
| `video-publish-scheduler.yml` | `active` | schedule,workflow_dispatch | 7 * * * * | — | schedule |
| `videos-refusal-probe-throwaway.yml` | `active` | workflow_dispatch | — | — | probe |
| `workers-quota-alert.yml` | `active` | schedule,workflow_dispatch | 17 */3 * * * | — | quota |
| `youtube-availability.yml` | `active` | schedule,workflow_dispatch | 23 6 * * * | — | check |
| `youtube-readiness.yml` | `active` | workflow_dispatch,schedule | 23 5 * * * | production | readiness |
| `youtube-video-privacy.yml` | `active` | workflow_dispatch | — | production | privacy,readiness |
| `zikr-weekly-read.yml` | `active` | schedule,workflow_dispatch | 0 8 * * 0 | — | read |

## Production-environment guard review — 2026-12-23

All 44 workflow files whose inventory row declares `environment: production` were scanned directly from `main` for top-level job names, job-level conditions, presence of an explicit `refs/heads/main` guard, production-environment declaration, referenced secret names, and concurrency declaration. This is a structured first-pass safety screen; it does not certify effective permissions, every step's external side effects, full event/path-filter semantics, or provider-side results for all 44 files.

### Guard changes merged or pending

| Scope | Result | Evidence |
|---|---|---|
| Six production migration workflows (including corpus narrative) | Merged | [PR #2023](https://github.com/zikrmediaofficial-Main/Zikr/pull/2023), main commit `c63d167338c08d91c80b173e3dba16f7107f02a9`; workflow-level regression test added. |
| Seven video/YouTube jobs: enqueue, HF provider smoke, Quran Tafsir sync, recitation repair, YouTube readiness, and both YouTube privacy jobs | Pending review/merge | [PR #2024](https://github.com/zikrmediaofficial-Main/Zikr/pull/2024). Do not count as fixed until merged and main rechecked. |
| `pages-preview.yml` | Open exception | [Issue #2015](https://github.com/zikrmediaofficial-Main/Zikr/issues/2015): production service-role key enters the preview build; missing explicit main guard; artifact exposure needs a dedicated check. |
| `cloudinary-private-upload-smoke.yml` | Open exception | [Issue #2020](https://github.com/zikrmediaofficial-Main/Zikr/issues/2020): trigger points to a stale branch and workflow retains production upload credentials. |

### Related high-risk manual operations outside the 44-file set

- `deploy-netlify.yml` can perform a production Netlify deploy without a main-only gate or protected production environment — [#2014](https://github.com/zikrmediaofficial-Main/Zikr/issues/2014).
- `db-query.yml` accepts arbitrary SQL against production Management API; the first-token check is not a true read-only boundary, and `allow_write` bypasses it. `db-reindex-hadiths-search.yml` and `db-vacuum-hadiths.yml` also mutate the production database — [#2016](https://github.com/zikrmediaofficial-Main/Zikr/issues/2016). Do not replace this with a regex allowlist; use fixed audited queries or a true read-only role/transaction.
- `provision-smoke-account.yml` and `provision-panel-reader.yml` use service-role credentials without main/protected-environment gates — [#2017](https://github.com/zikrmediaofficial-Main/Zikr/issues/2017).
- `ops-purge-paths.yml` can purge the live Worker and edge cache using production secrets without a main/protected-environment gate — [#2018](https://github.com/zikrmediaofficial-Main/Zikr/issues/2018).

No production workflow was dispatched as part of this source review. The remaining exception set must be fixed or accepted by the accountable owner before Phase 0 can close.

## Remaining Phase 0 work

- [x] Record all 124 files' event triggers, UTC cron declarations, production-environment presence, and top-level job names in the per-file matrix.
- [x] Read the provider state for all 124 workflows: 123 active and one manually disabled.
- [x] Screen all 44 production-environment workflow files for top-level jobs, main-ref guards, environment, referenced secret names, and concurrency; see the detailed exceptions above.
- [ ] Complete deeper step-level permission, event/path-filter, external dispatch, run-history, and provider-side-effect review for the remaining high-risk workflows; do not claim this is complete for all 124 workflows.
- [ ] Resolve the intended state/ownership of `postdeploy-load-check.yml` without enabling it until the duplicate-probe/rollback question is proved.
- [ ] Reconcile Cloudflare Cron dispatch targets with native GitHub schedules and verify stopped-Worker behavior, idempotency, and provider-side effects. Live `zikr-cron-trigger` Cron is confirmed as `*/5 * * * *`; target/fallback semantics remain open in #2006.
- [ ] Reconcile canonical host/provider identity in dated docs and Supabase Auth config against live provider settings.
- [ ] Record the final PR merge SHA and recheck `main` before marking Phase 0 closed.
