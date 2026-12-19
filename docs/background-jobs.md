# Background jobs runbook

ZIKR's recurring production video queue is executed by GitHub Actions `generate-ai-video.yml`. External social publishing is a separate worker in `publish-social.yml`, triggered after successful video or written-content generation, every 15 minutes for bounded queue retries, or by explicit manual dispatch. Automated video QA still gates video items. `scripts/run-background-jobs.ts` is the shared worker entrypoint; CircleCI does not execute it for production video/social work.

## Production video generation

GitHub Actions runs video generation four times per day at 03:17, 09:17, 15:17, and 21:17 UTC, with a manual dispatch path for Run Now/recovery. The social workflow also drains up to five eligible queue items every 15 minutes at minutes 07, 22, 37, and 52 UTC. A successful video-generation or written-content run triggers an immediate separate social job; the bounded schedule retries deferred/partial items after provider cooldowns. It does not run on source pushes. Manual recovery is available only from main. Commits and merges do not start production video generation.

GitHub Actions invokes `pnpm background:jobs` with free Hugging Face video providers (`LTX Fast` and `Wan`) enabled first and the deterministic FFmpeg template renderer as the automatic fallback. `VIDEO_FREE_ONLY=true` excludes paid/custom providers and keeps Gemini text generation off. Production generation uses trusted Quran/Hadith/Dua content, Arabic fonts, verified HTTPS Quran recitation audio, and Arabic TTS where allowed. Completed MP4 bytes are uploaded directly from the GitHub runner to Cloudinary; generated videos and human narration files must not be staged in Supabase Storage. Supabase stores only the generation queue, content metadata, and audit records. Source religious text remains locked and is never rewritten.

The queue is idempotent through `video_generation_requests.automation_key` and conditional pending claims, so scheduled reruns do not create duplicate automated jobs.

`VIDEO_AUTOMATION_DRY_RUN=true` also suppresses scheduled internal site publication for `videos` and `all` worker targets, so a rehearsal cannot claim or publish `content_publish_queue` rows. The separate social publisher is not controlled by this flag; keep `SOCIAL_PUBLISH_ENABLED=false` when no external publishing is intended.

Admin **Run Now** is a one-shot dispatch signal stored in `admin_settings.video_automation_run_now`. The video worker consumes it after it has processed at least one request, even when the batch contains both successful and failed items. Failed rows retain their own queue retry state and are not retried by repeatedly replaying the same Run Now signal. A disabled worker, social-only run, or run that processed zero video rows does not consume the request. Each `video_automation_runs` audit row records the actual worker start timestamp and completion timestamp explicitly.

## Automated-QA external social publishing

The social publisher runs separately from rendering and written-content generation. A successful `generate-ai-video.yml` or `generate-written-content.yml` run may trigger `publish-social.yml`; an administrator may also dispatch the social workflow manually. A bounded 15-minute schedule (UTC minutes 07, 22, 37, 52) drains up to five eligible items and retries deferred/partial provider results after cooldowns. It has no push trigger. The workflow validates stored Facebook Page credentials and the stored YouTube OAuth scopes before enabling each provider. YouTube requires `youtube.upload`, `youtube.readonly`, and `yt-analytics.readonly`; no channel-delete scope is requested. If neither provider is verified, no queue row is claimed.

Only rows created on or after `SOCIAL_PUBLISH_AFTER` are eligible. Historical social queue records are not replayed. Videos require a complete automated five-part QA result (source, audio, visuals, captions, rights) bound to the exact source/content/template/MP4 fingerprint. The social worker rechecks this approval immediately before every provider call. General-audience and Kids videos may publish after all five automated QA checks pass and the exact source/content/template/MP4 fingerprint matches. Kids videos additionally require child-safety QA, an explicit Kids audience, and complete age-appropriate series metadata; no separate human approval is required. The opt-in Kids catalog reconciler runs inside this same worker and therefore pauses whenever the Admin auto-publish setting or `SOCIAL_PUBLISH_ENABLED` gate prevents the worker from starting. Published provider IDs are persisted per platform, so a retry may only target unfinished platforms. Insights sync is opt-in and remains off during publishing runs to limit database reads. The dedicated `sync-social-insights.yml` workflow runs daily with `BACKGROUND_JOB_TARGET=insights` and `SOCIAL_PUBLISH_ENABLED=false`, so analytics refresh cannot claim or publish queue rows.

Published Cloudinary video URLs are permanent playback masters referenced by `public.videos`. Social delivery never deletes them. Only a separate Supabase staging copy may be removed by the storage-retention worker after the 48-hour grace period and after verifying the published platform IDs and absence of other references.

The video worker reads the Admin `video_automation_ai_attempts_per_run` budget at runtime (0–4) after settings are loaded. It uses only the configured free Hugging Face providers; when the attempt budget is exhausted or all providers fail, the deterministic FFmpeg template fallback remains available. The production default is four attempts per worker cycle; no paid provider is silently enabled.

Child-directed videos are stored in the dedicated `kids-stories` category and queried only by the Kids video library through the explicit `metadata.audience = kids` filter. The general `/videos` route excludes the Kids category and audience. The one-time legacy QA backfill revalidates published source text, Kids story contracts, stored source/content fingerprints, the current QA checklist, and live Cloudinary media availability. It only records passed or blocked QA snapshots; it never republishes or enqueues historical items.

A partial video batch is not a workflow-wide failure when at least one video passes all QA checks: failed items remain failed in the audit, while the successful rows stay eligible for the dependent social publisher. A wholly failed generation batch, a social provider failure, or an internal site-publishing failure still fails the workflow. The video generation worker stores verified MP4 files in Cloudinary and registers them in the ZIKR `videos` catalog. Internal site publication uses `content_publish_queue` with `content_table=videos`; external social delivery uses a separate `social_publish_queue` worker. Both paths are independent. Explicitly unpublishing an admin-managed item cancels its queued/in-flight site schedule; the worker revalidates story approval and commits only while its queue claim remains active. Generated video rows must match a completed, snapshot-approved generation request; Kids rows additionally require the dedicated Kids QA pass.

## Written Facebook and internal site content generator

GitHub Actions `.github/workflows/generate-written-content.yml` creates written drafts from approved source records. It runs three times per day and is separate from video generation. It uses `GEMINI_API_KEY` and the Supabase service-role secret in the protected production environment. Each generated draft keeps its unpublished ZIKR article in `articles`, scheduled through `content_publish_queue` with `content_table=articles`, and also creates one idempotent `social_publish_queue` row with `content_type=written_post`, `target_platforms=[facebook]`, and no video URL. The existing social worker publishes that row as a Page feed text post; video QA checks apply only to video content. The written-post administration page is `/admin/social/written-studio`. On each generator run, the worker also catches up recent existing written articles only when their saved source-verification and quality-pass flags are both true; it spaces this legacy backfill eight hours apart and uses the same source automation key to prevent duplicate Facebook delivery.

The generator has a bounded daily target and per-run batch size. It stores source ID/reference, category, model/version, content hash, and quality checks. Quran, Hadith, Dua, and Adhkar source text is inserted from the source record without AI rewriting; AI may only write the surrounding hook/reflection. A rejected, malformed, insufficient, or unreviewed source is skipped and never queued. Queue duplicate checks and daily-count reads fail closed.

Published Adhkar source records are currently unavailable in the production content tables; the category remains supported in code but is disabled in the Admin selector until reviewed, published source material is seeded. The generator does not invent or reconstruct devotional formulas.

The scheduled generator explicitly enables Kids source selection for its owner-managed daily automation. Manual workflow dispatch defaults `allow_kids` to false; the admin API only enables it for callers with `kids.manage`, and social-only automatic requests remain general-audience only. Explicit Kids-category requests without that permission are rejected before dispatch.

The workflow expects a GitHub Actions secret `GEMINI_API_KEY` in the production environment. Vercel environment variables do not automatically become GitHub Actions secrets. Configure the GitHub secret separately before expecting scheduled written content generation to run. The worker does not require or store generated video files.

## Current schedules and bounded work

```text
Video generation: 4 runs/day
Social publisher: after successful video generation plus every 15 minutes (UTC minutes 07, 22, 37, 52); up to 5 eligible videos per run
Admin social worker button: dispatches `publish-social.yml` with `operation=publish_queue`; provider preflight + admin auto-publish setting + per-video automated QA approval are all required
Admin video Run Now: direct GitHub workflow dispatch from the admin action
English content sync: daily, at most 5 article translations and 25 Hadith records by default
Video length: 25 seconds by default; two bounded free-AI attempts per run, then deterministic FFmpeg fallback
```

The daily English content sync uses one shared runner for one article batch and one Hadith batch. Article work is capped at five by default and uses one configured Gemini key/model request per article; it does not retry the same batch ten times or rotate through API keys/models. Hadith work is capped at 25 records by default. Manual dispatch remains available, with script-level upper bounds.

## The scheduler misses ticks, so a watchdog is a mitigation, not a mechanism

Measured on 2026-12-19, on the two workflows whose cadence the channel depends on:

- `served-commit-dispatch.yml` is on `17,47 * * * *`. The runs that exist are 04:23, 05:17 and 06:17 -
  roughly hourly, not twice-hourly - and after it was repaired at 06:33Z there was no run at all for
  06:47 or 07:17. The next one that did fire, at 07:33Z, was green and read the served commit, main
  and the in-flight deploy correctly; it held because a deploy was already running.
- `scheduler-watchdog.yml` is on `7,22,37,52 * * * *`. The 07:22 tick produced no run. The 07:30 tick
  did, started `publish-social.yml` at 07:30:25Z, and that run is what first attempted the queued
  film.

So the guarantee that publishing never stops, and the guarantee that a merge reaches production
without a person dispatching it, both currently rest on a scheduler that drops ticks, and on a
watchdog that starts work late when it notices. A watchdog is a mitigation: it narrows the window
between a missed tick and the next one, and it cannot close it. Two things would make it a
mechanism rather than a mitigation - a queue-time trigger instead of a clock, so a due row starts
work rather than waiting to be noticed, and a single scheduler that owns the cadence and records
every tick it fires, so a missing tick is visible instead of silent.

## Recovery

Use GitHub Actions workflow dispatch for deliberate video generation, written-content generation, or immediate social publishing recovery. The social schedule also retries deferred items automatically. Social delivery runs only when the protected workflow preflight passes, `SOCIAL_PUBLISH_ENABLED=true`, each requested provider has valid credentials, the administrator has enabled auto-publish, and each video has a current, complete automated QA fingerprint. No manual review is required for general-audience videos that pass the current automated QA fingerprint. Kids videos remain blocked until their child-safety QA, complete series metadata, and exact automated approval fingerprint all pass. CircleCI is reserved for application/Android builds, documentation/release artifacts, English-content sync, Supabase gates, and explicit release operations.

The prayer notification path remains separate: Supabase `pg_cron` invokes `prayer-notification-worker` every minute.

The legacy Supabase `zikr-video-processing` job is retired, and the old Vercel compatibility endpoint has been deleted. No replacement Vercel scheduler exists.

## Safety

Queue claiming is conditional on `status=pending`, and automation keys prevent duplicate generated videos and duplicate social queue records. Provider secrets remain server-side. Translation and Hadith sync failures now return a failing process status so Actions cannot mark a partially failed batch green.

A generated video is only considered published when the provider returns its publication identifier and the queue records the provider result.

**Last updated:** November 15, 2026
