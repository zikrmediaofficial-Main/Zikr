# Scheduled workflows paused on 2026-12-18

The project's Supabase instance is on the free NANO plan. On the evening of 2026-12-18 the
dashboard showed the disk IO budget depleted, with Egress at 14.0 of 5 GB, Log Ingestion at 4.06 of
1 GB and Log Query at 228.4 of 100 GB. The instance then accepted reads and returned zero bytes:
`/rest/v1/article_categories` timed out at 25 seconds on HTTP/1.1 and dropped the stream with a
protocol error on HTTP/2, while `/api/health` answered in one second. The database was at 0 of
500 MB with 9 monthly active users, so the cause was traffic, not data.

31 scheduled workflows were paused with `PUT /repos/{owner}/{repo}/actions/workflows/{id}/disable`
so the burst allowance could recover, and three more followed once a second scheduler was found.
**All 34 were restored the same night at the owner's instruction, and every workflow in this
repository is `state: active`.** This file is kept as the record of what a free-tier exhaustion
looked like from the inside, not as a to-do.

## The list

| workflow | schedule it was on |
| --- | --- |
| audit-video-media.yml | daily 04:41 |
| auto-publish-android-release.yml | every 10 minutes |
| english-content-sync.yml | daily 07:15 |
| error-rate-nightly.yml | daily 03:43 |
| expand-held-articles.yml | daily 06:23 |
| generate-ai-video.yml | daily 03:17 |
| generate-written-content.yml | 07:15, 13:15, 19:15 |
| hadith-text-guard.yml | Tuesdays 03:23 |
| link-related-content.yml | every 6 hours |
| live-chrome-nightly.yml | daily 03:37 |
| migration-coverage-full-sweep.yml | daily 03:00 |
| prerender-guard-broken-build.yml | Mondays 04:17 |
| quran-tafsir-en-sync.yml | daily 04:40 |
| ramadan-streams-nightly.yml | daily 03:23 |
| recitation-timings-nightly.yml | daily 02:23 |
| repo-health.yml | every 6 hours |
| resource-usage-daily.yml | daily 03:10 |
| scheduler-watchdog.yml | every 15 minutes |
| screen-clip-library-text.yml | every 6 hours |
| served-commit-check.yml | every 30 minutes |
| served-commit-dispatch.yml | every 30 minutes |
| site-health.yml | every 15 minutes |
| static-freshness-nightly.yml | daily 04:23 |
| storage-retention.yml | daily 02:17 |
| sync-social-insights.yml | every 6 hours |
| video-master-retention.yml | daily 02:43 |
| video-publish-scheduler.yml | every 10 minutes |
| workers-quota-alert.yml | every 3 hours |
| youtube-availability.yml | daily 06:23 |
| youtube-readiness.yml | daily 05:23 |
| zikr-weekly-read.yml | Sundays 08:00 |

## Deliberately left running

- `supabase-production-health.yml` (daily 05:23) reads a single row and is the only scheduled
  signal that would tell us the database is answering again.
- Every workflow that runs only on `workflow_dispatch`, `workflow_run` or a push spends nothing
  unless a person or a merge starts it, so none of those was touched. That includes the two a merge
  needs: `quality-gate.yml` (pull request) and `deploy-cloudflare.yml` (push to main).

## The restoration, in order

- **18:38** - 31 scheduled workflows paused.
- **19:19** - three more paused: `publish-social`, `publish-site-content`, `publish-stall-guard`.
  GitHub's `schedule:` blocks are not the only scheduler: `workers/cron-trigger/index.mjs` is a
  Cloudflare Worker that dispatches those three on its own timers, so they kept running after the
  scheduled ones were paused. A disabled workflow refuses a dispatch, so pausing the workflow itself
  is what stopped them. The Worker was not changed.
- **21:49** - eleven content and publishing workflows restored, after the owner said publishing must
  never stop. A switched-off publisher cannot recover by itself when the database returns; a
  publisher that runs and fails can.
- **21:50** - the remaining 23 restored, after the owner said every paused workflow was to go back on.

## What actually burned the budget

Not the scheduled workflows. The static-pages job ran the article-catalogue bake on every push to
every pull request, and the bake read the whole article table twice plus every body once - 175
articles per run - with fifteen pull requests open. That is fixed on main: a pull request bakes the
committed catalogue and opens no database connection, and the refresh happens once, on a deploy or a
scheduled run.

The workflows restored here are cheap by comparison. Most hit the site or the Cloudflare API rather
than the database.

## What is still true

The database itself was still not answering reads when this was written - a keyed read of
`/rest/v1/article_categories` returned HTTP 522 after 19.7 seconds. Anything that needs it will be
red until it does. That is expected, and it is not a reason to pause anything again.
