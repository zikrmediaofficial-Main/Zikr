# Scheduled workflows paused on 2026-12-18

The project's Supabase instance is on the free NANO plan. On the evening of 2026-12-18 the
dashboard showed the disk IO budget depleted, with Egress at 14.0 of 5 GB, Log Ingestion at 4.06 of
1 GB and Log Query at 228.4 of 100 GB. The instance then accepted reads and returned zero bytes:
`/rest/v1/article_categories` timed out at 25 seconds on HTTP/1.1 and dropped the stream with a
protocol error on HTTP/2, while `/api/health` answered in one second. The database was at 0 of
500 MB with 9 monthly active users, so the cause was traffic, not data.

31 scheduled workflows were paused with `PUT /repos/{owner}/{repo}/actions/workflows/{id}/disable`
so the burst allowance can recover. They are listed below so the re-enable is mechanical. Nothing
was deleted, edited or migrated: each one is `state: disabled_manually` and re-enables with the same
call and `enable`.

Re-enable them when an authenticated read of the content tables returns, then confirm each is
`state: active`.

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
