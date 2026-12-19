# ZIKR — Video Generation & Social Publishing Runbook

## Current ownership

| Responsibility | Owner | Workflow |
|---|---|---|
| Video generation | GitHub Actions | `.github/workflows/generate-ai-video.yml` |
| Internal website video publication | GitHub Actions + Supabase | `content_publish_queue` |
| External social publishing | Source-verified text posts; automated-QA-gated general and Kids videos | `.github/workflows/publish-social.yml` after generation, every 15 minutes, or manual dispatch |
| Application build/documentation | CircleCI | `application-build-docs` |
| Android build/signing | CircleCI | `android-rebuild` |
| Prayer notifications | Supabase | `prayer-notification-worker` + pg_cron |
| Source-verified content agent (currently skip-only; parser work pending) | Supabase | `source-verified-content-agent` + pg_cron |

There is no CircleCI production video worker and no Vercel Cron for video publication. External social publishing is separate from rendering and requires provider preflight and administrator enablement. General-audience and Kids video rows require five passing automated QA checks and a matching source/media fingerprint. Kids rows also require child-safety QA and complete age-appropriate series metadata; no separate human approval is required for video publication. Source-verified written text rows use the written-content quality gate.

## Video pipeline

Production video generation runs four times daily:

- 03:17 UTC
- 09:17 UTC
- 15:17 UTC
- 21:17 UTC

The same workflow also exposes a deliberate manual dispatch for recovery or an admin Run Now request.

The worker executes:

`pnpm background:jobs`

The canonical rendering path is the deterministic FFmpeg template renderer. Source religious text is treated as authoritative; AI may be used only for optional supporting layers such as reflections/captions. The worker reads the Admin `video_automation_ai_attempts_per_run` setting at runtime (0–4 attempts per worker cycle); the production default is four free Hugging Face provider attempts, followed by deterministic FFmpeg fallback. The production duration default is 25 seconds, with the Admin override bounded from 10 to 45 seconds. No paid provider is silently enabled.

Queue safety is enforced through:

- idempotent automation keys;
- conditional queue claims;
- stale-processing recovery;
- bounded retry attempts;
- separate generation and publication responsibilities.

Video generation may enqueue a new row in `social_publish_queue`, but it must not publish directly. The social worker is triggered immediately after a successful video workflow, by an explicit manual dispatch, and by a bounded 15-minute schedule (UTC minutes 07, 22, 37, 52) that drains up to five eligible rows and retries deferred/partial provider results after cooldowns.

## The publish slots, in both zones

The schedule is a table, `video_publish_slots`, and it is the only thing that decides when a film may
publish. Read this before reasoning about a slot; on 2026-12-18 the same fact was derived wrong twice in
one afternoon - once by reading `18:00Z` as a Friday slot, once by a deferral writing a time the target day
does not offer.

| Cairo | UTC | Which days |
|---|---|---|
| 06:30 | 03:30Z | every day |
| 08:00 | 05:00Z | every day |
| 11:30 | 09:30Z | Friday only |
| 13:30 | 11:30Z | Friday only |
| 16:00 | 14:00Z | Friday only |
| 18:00 | 16:00Z | every day |
| 20:00 | 18:00Z | every day |

So a Saturday has **06:30, 08:00, 18:00 and 20:00 Cairo** - and a Friday has all seven. A row written at
11:30 Cairo on a Saturday is on a slot the schedule does not offer that day, and the publisher will move it
to a real one when it comes due.

**Two rules that follow from the table:**

1. **Record times in both zones, and read the row back after writing it.** `18:00Z` alone is ambiguous to a
   reader and `18:00` alone is ambiguous to everyone; `18:00 Cairo (16:00Z)` cannot be misread. And a pair you
   wrote is a pair you believed when you wrote it - on 2026-12-18 a row was set to `03:30Z` and described as
   «06:30 Cairo» in six messages, and it was 05:30 Cairo, because Egypt is UTC+2 in December. The convention
   is what made it visible; reading the row back is what made it visible that day.

   The pattern behind three defects in one day: **a stored copy of a fact that already exists somewhere is a
   copy that will disagree.** A verse line written into the row instead of read from the corpus, a publish slot
   written by hand instead of resolved from the table, and an approval marker written on the row instead of
   derived from the approval. Derive it, or accept that it will drift.
2. **A deferral goes through `resolveNextVideoPublishAt`, never through a hand-written timestamp.** The
   rebalance pass in `scripts/jobs/social-publishing.ts` already does this for any row that comes due: it
   loads the slots and rewrites `scheduled_at` onto the next real one, and it throws rather than falling back
   to default times if the table cannot be read. A hand-written time bypasses all of that and produces a
   film at an hour the schedule never chose.

## Internal ZIKR video publication

Completed MP4s are uploaded to Cloudinary and registered in the ZIKR `videos` table with the `zikr_internal_video_factory` metadata marker. Each record is initially unpublished. The site-owned `content_publish_queue` then publishes the video to the ZIKR website after verifying that its media URL is HTTPS on `res.cloudinary.com` and that the record has not been purged. General-audience internal videos appear in `/videos`; child-directed videos with `metadata.audience=kids` are assigned to the dedicated `kids-stories` category and the separate `/kids/videos` library. Kids media is excluded from the general feed, while the Kids library enforces an explicit audience and generator filter.

This queue is not a social queue. No video-generation step may enqueue `social_publish_queue`, call a provider upload endpoint, or require a social publishing permission. Template previews are explicitly excluded from public publication.

## Automated QA and Kids external social publishing

Social delivery is a separate worker, never part of the renderer. After a successful video-generation run, GitHub Actions invokes `.github/workflows/publish-social.yml`; an administrator can also dispatch it manually. A bounded 15-minute schedule also drains up to five eligible rows and retries deferred/partial results after provider cooldowns. The workflow validates the connected Facebook Page and a YouTube OAuth refresh credential with `youtube.upload`, `youtube.readonly`, and `yt-analytics.readonly` before enabling each provider. No delete scope is requested. If provider readiness fails, that provider remains disabled and no rows are claimed for it.

Only newly created rows at or after `SOCIAL_PUBLISH_AFTER` are eligible. The historic queue is excluded from automatic replay. Each video must pass automated source, audio, visuals, captions, and rights checks recorded on its generation request and bound to the exact source/content/template/MP4 fingerprint. The worker rechecks this immutable automated QA record immediately before every provider call; missing, stale, changed, or failed checks block publication. Kids videos additionally require explicit Kids audience, passing child-safety QA, and complete age-appropriate series metadata. No separate human review record is required once the complete source-locked QA contract passes. The admin video-review screen reports the automatic QA outcome and does not provide a manual override for Kids video publication. Provider results and remote IDs are stored per platform to prevent duplicate publishing. Social insights are refreshed by the dedicated daily `sync-social-insights.yml` workflow and after relevant changes reach `main`; that analytics-only worker disables social publishing explicitly and does not claim queue rows.

The internal website video catalog and `content_publish_queue` remain independent from external social delivery. A video may appear on the ZIKR website without being posted publicly to a social platform.

## A completed row is not a queued row: the fourth state

Every state we describe is a queue state - queued, processing, published, partial, failed, retired - and a
`video_generation_requests` row can be `completed`, with a rendered MP4 on Cloudinary, and have no
`social_publish_queue` row at all. Nothing is due to pick it up, so no sweep sees it and it never publishes.
It sits there.

That is not an error, and it is not the same as a failure. It is the state a film is in between "the file
exists" and "somebody scheduled it", and it is where six surah films sat on 15-18 December 2026 with the card
label in place of the verse: two of them published, the rest waited. A wrong film in this state is invisible
rather than broken, and the only way to find it is to look for it:

```sql
select r.id, r.title, r.created_at
from video_generation_requests r
where r.status = 'completed'
  and r.video_url is not null
  and not exists (select 1 from social_publish_queue q where q.content_id = r.id)
order by r.created_at desc;
```

A row that is completed, measured and correct is a film waiting for a slot. A row that has been completed and
unscheduled for longer than the scheduling window is either waiting for a decision or forgotten, and the query
above is how a person tells which. When this state is checked, say which of the two it is on the row rather
than leaving the next reader to guess.

## Where a published film's platform ids live

`video_generation_requests.youtube_id` and `.facebook_id` are not where the ids are. On the seven quran rows
created 15-18 December 2026 both columns are NULL on every row, while all five published rows carry their real
ids in `social_publish_queue.metadata.platformResults` - `youtube.remoteId`, and `facebook_reels.remoteId` with
`facebook_reels.videoId` as the numeric form. A header, report or sweep that reads the two columns will show
blanks for those films forever, and a blank read as "never published" is the same failure as a completed row
with no queue row: the film is live and invisible to the instrument.

```sql
select q.content_id, q.status, q.published_at,
       q.metadata->'platformResults'->'youtube'->>'remoteId' as youtube_id,
       q.metadata->'platformResults'->'facebook_reels'->>'remoteId' as facebook_reel_id
from social_publish_queue q
where q.status = 'published'
order by q.published_at desc;
```

One row also shows why a remote id is not the same thing as a publish. Queue row `43f888e9` (content
`4806ab4f`, «تدبر سورة الفاتحة: خريطة العبودية والهداية») targeted `facebook_reels` only, yet its metadata
carries `platformResults.youtube.remoteId = eND1FOK1aeI`. That video is live and public on the channel, and its
own publish date is 3 December 2026, twelve days before the queue row was created on 15 December. The id was
recorded from an earlier upload of the same title onto a row that sent nothing to YouTube; it is not evidence
that this row published there.

So read the id from `metadata.platformResults`, then check the platform's own publish date against the row's
`created_at` before saying a row published a film to that platform. A remote id on a row is a reference, not a
receipt.

## Admin Run Now

Admin Run Now does not run a second scheduler; the shared social queue has one bounded 15-minute retry schedule plus the immediate post-generation trigger.

The admin action dispatches the canonical GitHub video workflow directly. The workflow concurrency group prevents overlapping production generations.

## Recovery

Use GitHub Actions workflow dispatch for deliberate video or social recovery.

Do not add:

- Vercel Cron;
- Supabase pg_cron for video/social;
- CircleCI `scripts/run-background-jobs.ts`;
- a second social publisher.

## Relevant verification

```bash
pnpm scheduler:check
pnpm video:contract:check
pnpm voice:factory:check
pnpm video:factory:check
pnpm video:qa:check
pnpm social:publish:check
pnpm video:engine:check
```

For the complete ownership matrix, see `docs/AUTOMATION_OWNERSHIP_2026-10-08.md`.
For queue internals, see `docs/background-jobs.md`.


## Written Facebook posts and internal website content

The written-content factory runs through `.github/workflows/generate-written-content.yml`, independently from video rendering. It selects published/reviewed source records, preserves Quran/Hadith/Dua/Adhkar quotations verbatim, and creates unpublished ZIKR website articles. Website scheduling remains in `content_publish_queue` with `content_table=articles`.

For each generated draft, the same job also creates one idempotent `social_publish_queue` record with `content_type=written_post`, `target_platforms=[facebook]`, and no video asset. The existing social worker publishes it as a Facebook Page feed text post through the existing Page `/feed` adapter; video QA remains mandatory for video records only. The dedicated Admin route is `/admin/social/written-studio`. The social publisher workflow starts after either successful video generation or successful written-content generation, and its bounded schedule remains the retry fallback. The workflow requires `GEMINI_API_KEY` as a GitHub Actions secret in the production environment. Vercel environment variables are not automatically available to GitHub Actions.

## Generated media lifecycle

The Cloudinary video URL stored in `public.videos` is the permanent playback master for the ZIKR website and must never be deleted by social publishing or storage retention. Social delivery does not delete media masters. If a separate Supabase staging copy exists, only that redundant copy may be removed after the 48-hour grace period, confirmed remote IDs for all requested platforms, and a reference check. Partial publication retains staging media for unfinished targets and retries only targets without a confirmed remote ID. Queue records, remote IDs, source references, and audit metadata remain available.

## Optional additional Hugging Face Spaces

The video worker accepts up to five additional public Spaces through the persisted Admin setting `video_custom_spaces` (or the GitHub Actions variable `HF_VIDEO_CUSTOM_SPACES`), using a JSON array such as:
[{"space":"r3gm/wan2-2-fp8da-aoti-preview2","variant":"wan2_2_fast_extended","enabled":true},{"space":"owner/space-two","variant":"ltx_fast","enabled":true}]

Supported adapters are explicit: `wan2_2_fast` (9 inputs), `wan2_2_fast_extended` (19 inputs, validated against the current r3gm Wan 2.2 Gradio UI contract), and `ltx_fast` (13 inputs). Custom Spaces are attempted before the approved clip library and FFmpeg fallback, but after the built-in LTX/Wan providers. Each Space must match its selected adapter contract; any other input/output signature needs a dedicated adapter before use. The worker strips the Hugging Face credential from custom public Space calls. Free quotas, queue availability and runtime availability are controlled by the Space owner and Hugging Face; VIDEO_FREE_ONLY=true does not guarantee unlimited free GPU time. Commercial terms are a separate question and are recorded per model in docs/VIDEO_PROVIDER_LICENCES.md - Wan 2.2 is Apache-2.0, LTX-Video is a custom licence nobody here has read, and an unread licence is not a settled one.


## Social channel connection and environment placement — 2026-11-06

The public social/video hub is `/videos`. It reads the official YouTube feed and the non-secret Facebook Page profile from the server-side social profile cache. Visitors can play YouTube embeds, open YouTube to subscribe or like with their own Google account, open/follow the Facebook Page with their own Facebook account, and like internally published ZIKR videos after signing in to ZIKR.

### Vercel Production environment

Keep these values in Vercel Project → Settings → Environment Variables (Production), not in client-visible variables:

- Core: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
- Facebook OAuth: `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`, `FACEBOOK_GRAPH_API_VERSION=v26.0`. Set `FACEBOOK_PAGE_ID` when the connected Meta account manages more than one Page; it selects the intended Page.
- YouTube: `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_API_KEY`, `YOUTUBE_CHANNEL_ID`.
- Public app URLs: `NEXT_PUBLIC_SITE_URL=https://zikrmediaofficial.dpdns.org`, `AUTH_CALLBACK_URL=https://zikrmediaofficial.dpdns.org/auth/callback`, and the canonical `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

Never prefix an app secret, service-role key, OAuth refresh token, or Page access token with `NEXT_PUBLIC_`.

### GitHub Actions → production environment

The video and social workers run in GitHub Actions, so Vercel secrets are not inherited by them. Add these as GitHub repository/environment **Secrets** under the `production` environment:

- `SUPABASE_SERVICE_ROLE_KEY` (the workflow also accepts the legacy `SUPABASE_SERVICE_KEY` name)
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`
- Optional: `HF_TOKEN` (public Hugging Face Spaces may still impose their own free quotas)
- Optional alerting: `ADMIN_QUEUE_ALERT_WEBHOOK_URL`, `ADMIN_QUEUE_ALERT_WEBHOOK_SECRET` (or `WEBHOOK_SECRET`), `RESEND_API_KEY`.

Add these as GitHub Actions **Variables** in the same `production` environment when you need to override the defaults:

- `FACEBOOK_PUBLISHING_ENABLED=true`
- `YOUTUBE_PUBLISHING_ENABLED=true`
- `FACEBOOK_GRAPH_API_VERSION=v26.0`
- Optional `HF_VIDEO_CUSTOM_SPACES` JSON array.

The workflows already supply the canonical Supabase URL and social publishing enable flag; do not create duplicate Vercel Cron or Supabase cron workers for video/social publishing.

### Supabase — what to enter

Do **not** paste Meta App Secret, Google OAuth Client Secret, YouTube refresh tokens, Facebook Page tokens, Cloudinary secrets, or GitHub worker secrets into Supabase Project → Edge Function Secrets. The app stores provider credentials after the administrator completes OAuth:

- Facebook Page credentials: `social_platform_credentials` (RLS-protected).
- YouTube OAuth refresh credential and granted scopes: `youtube_oauth_credentials` (RLS-protected).
- Public, non-secret Page/channel profile metadata: `social_platform_profiles`.

The Facebook callback must be registered in Meta Developers as:

`https://zikrmediaofficial.dpdns.org/api/admin/social/facebook/callback`

After deploying, sign in with a ZIKR administrator, open `/admin/social`, and connect the intended Facebook Page and YouTube channel once. Grant the requested publishing/read scopes. If the Meta account manages multiple Pages, set `FACEBOOK_PAGE_ID` in Vercel before connecting so the callback cannot select the wrong Page. Do not manually copy access tokens into the database.

### Current automation and approval boundary

Production video generation is configured for a daily target of 20, in four UTC runs (03:17, 09:17, 15:17, 21:17), with a hard daily ceiling of 24. Provider quotas, storage availability, and source validation can reduce the actual number completed. Social publishing runs immediately after a successful video worker and is retried every 15 minutes (UTC minutes 07, 22, 37, 52), five eligible rows per run, with each connected platform checked independently.

External video publishing now uses a verified automated QA policy for the five checks (source, audio, visuals, captions, rights). The worker creates a system QA record only when every check passes and binds it to the exact source, content, template version, and MP4 URL; it revalidates that fingerprint immediately before each upload. Failed or uncertain checks are not auto-approved and are retained in the generation audit without public distribution. General-audience and Kids videos publish automatically after the five checks pass; Kids videos additionally require passing child-safety QA, explicit Kids audience, and complete age-appropriate series metadata. No separate human approval is required for Kids video publishing.

The live Supabase project has the private `video_likes` table and the `video_like_counts` summary table. Only authenticated users can add/remove their own likes; the pending visibility migration limits aggregate reads and direct authenticated inserts to videos visible through the full public catalog RLS policy, while viewer-like reads remain restricted to the authenticated user.


### OAuth callback and Facebook Page scopes

The production Google OAuth web client currently backs both the ZIKR Google sign-in configuration and the YouTube publishing connection. Its **Authorized redirect URIs** must contain both exact values:

- YouTube publishing callback: `https://zikrmediaofficial.dpdns.org/api/admin/social/youtube/callback`
- Supabase Google provider callback: `https://zqtssvlvmkzeeyqghqfk.supabase.co/auth/v1/callback`

Do not substitute the application's post-login `/auth/callback` route for the Supabase provider callback. Google validates the redirect URI against the specific OAuth client ID used in the request; protocol, hostname, path, and trailing slash must match exactly. The YouTube worker uses the same `YOUTUBE_CLIENT_ID` during authorization and token exchange.

Facebook Page publishing requests the least-privilege permissions required by the implemented workflow: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, and `read_insights`. The Page comment-moderation permission `pages_manage_engagement` is intentionally not requested or required for video posting. Add it only if a future, explicitly implemented comment-management feature needs it and Meta has enabled the permission for this app.

## Daily volume: 50 generated a day, 4 published (2026-12-13)

The owner raised the pilot cap from 2 to 4 videos a day (Telegram 44995136). The worker target (`DAILY_VIDEO_TARGET=4`, `MAX_VIDEO_DAILY_TARGET=4`) and the publish slots changed together: 11:22, 14:22, 17:52 and 20:52 Cairo time, one post per slot. Template videos publish to YouTube Shorts only: the Meta app is still in Development mode (owner, Dec 1 2026), so the worker keeps Facebook off for template renders. Layl episodes now publish automatically after QA like other videos. The editorial mix stays the stable 14-video cycle (Quran 4, Dua 4, Hadith 2, Kids 2, Adhkar 1, verified story 1). Providers stay free-only. Automated QA remains the publishing gate.

**2026-12-13 update.** Generation and publishing are decoupled. The worker target is 50 a day (`DAILY_VIDEO_TARGET=50`, `MAX_VIDEO_DAILY_TARGET=50`, dated override up to 100); the publish schedule still runs four slots a day. Films made ahead of a slot wait as inventory on purpose: the backlog is what lets the feed exist. Fifty is a first number, not a target. After three nights measure films produced, storage per film and the projection to the full 114 surahs before raising it, because the render ceiling (~500 a night measured on one core) is far above the disk budget.
