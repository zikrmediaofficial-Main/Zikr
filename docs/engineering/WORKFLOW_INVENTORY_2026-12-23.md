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

## Complete file and state census

All 124 files below were returned by the GitHub `.github/workflows/` directory listing and queried individually for provider workflow state. Every entry is `active` except `postdeploy-load-check.yml`, which is `disabled_manually`.

```text
android-native-login-test.yml
android-release-signing-preflight.yml
annotation-proof-throwaway.yml
app-version-agreement.yml
apply-corpus-narrative-migrations.yml
apply-hadith-index-migrations.yml
apply-library-search-migration.yml
apply-supabase-migration.yml
apply-tiktok-provider-migration.yml
apply-videos-public-read-policy.yml
audit-video-media.yml
auto-publish-android-release.yml
backfill-film-hash.yml
backfill-legacy-video-qa.yml
branch-push-lint.yml
build-android-release.yml
build-without-database.yml
cf-analytics.yml
ci-mirror.yml
circleci-config-validation.yml
cloudinary-private-upload-smoke.yml
contrast-nightly.yml
cron-worker-liveness.yml
d1-snapshot-throwaway.yml
db-explain-companion-search.yml
db-hadiths-index-choice.yml
db-query.yml
db-reindex-hadiths-search.yml
db-vacuum-hadiths.yml
dead-database-route-walk.yml
delete-cloudinary-assets.yml
delete-cloudinary-orphans.yml
deploy-cloudflare.yml
deploy-netlify.yml
deploy-serving-version.yml
deployed-contrast-schedule.yml
dispatch-android-release-recovery.yml
english-content-sync.yml
enqueue-approved-video.yml
error-rate-nightly.yml
expand-held-articles.yml
film-attribution-report.yml
free-tier-budget-daily.yml
generate-ai-video.yml
generate-written-content.yml
gpg-signing-test.yml
hadith-text-guard.yml
hady-seed-dry-run.yml
heartbeat-watchdog.yml
hf-video-provider-smoke.yml
hf-wan-extended-smoke.yml
kids-content-empty-unpublish.yml
kids-level-catalog.yml
link-related-content.yml
list-media-store.yml
live-chrome-nightly.yml
migration-coverage-full-sweep.yml
offline-pack-watch.yml
ops-purge-paths.yml
pages-preview.yml
plan-cloudinary-cleanup.yml
postdeploy-load-check.yml [disabled_manually]
prerender-guard-broken-build.yml
preview-contrast.yml
preview-worker-without-database.yml
production-build.yml
promo-library-upload.yml
promo-render.yml
provision-panel-reader.yml
provision-smoke-account.yml
publish-android-release-assets.yml
publish-site-content.yml
publish-social.yml
publish-stall-guard.yml
published-master-ratchet.yml
quality-gate.yml
quran-tafsir-en-sync.yml
ramadan-streams-nightly.yml
rebuild-osm-chunk.yml
recitation-timings-nightly.yml
reconcile-cloudinary-catalog.yml
reconcile-supabase-migration-history.yml
refresh-article-catalogue.yml
refresh-offline-content.yml
refresh-published-links.yml
release-finalization.yml
repair-channel-links.yml
repair-quran-credit.yml
repair-recitation-declarations.yml
repo-health.yml
resource-usage-daily.yml
resource-usage-hourly.yml
rewrite-published-descriptions.yml
scheduler-watchdog.yml
screen-clip-library-text.yml
served-commit-check.yml
served-commit-dispatch.yml
set-youtube-thumbnails.yml
sign-android-release-tag.yml
site-audio-orphan-retention.yml
site-health.yml
staging-two-accounts.yml
startup-lab.yml
static-freshness-nightly.yml
storage-retention.yml
studio-seed-series.yml
supabase-org-usage.yml
supabase-production-health.yml
supabase-restore-seed-data.yml
sync-social-insights.yml
unpublish-empty-videos-throwaway.yml
upload-episode-film.yml
upload-library-clip.yml
verify-deployed-commit.yml
verify-public-routes-dead-database.yml
verse-reflections.yml
video-master-retention.yml
video-publish-scheduler.yml
videos-refusal-probe-throwaway.yml
workers-quota-alert.yml
youtube-availability.yml
youtube-readiness.yml
youtube-video-privacy.yml
zikr-weekly-read.yml
```

## Remaining Phase 0 work

- [ ] Review the full per-file triggers, permissions, environment, concurrency, references, external dispatchers, last meaningful run, and effects. File-state census alone is not sufficient classification.
- [ ] Resolve the intended state/ownership of `postdeploy-load-check.yml` without enabling it until the duplicate-probe/rollback question is proved.
- [ ] Reconcile Cloudflare Cron dispatch targets with native GitHub schedules and verify idempotency and provider-side effects.
- [ ] Reconcile canonical host/provider identity in dated docs and Supabase Auth config against live provider settings.
- [ ] Record the final PR merge SHA and recheck `main` before marking Phase 0 closed.
