# ZIKR Social Publishing Operations

## Channel separation

Facebook, Facebook Reels, and YouTube share the durable delivery queue but execute as independent targets. The original `target_platforms` field is immutable during a retry; each target's result and retry count live in `metadata.platformResults` and `metadata.platformAttempts`.

GitHub Actions checks readiness independently. Facebook requires an enabled OAuth-managed Page credential in Supabase; YouTube requires the three YouTube OAuth secrets. The worker claims a row only when at least one selected target is enabled and still needs delivery. A missing or expired connection for one provider does not disable the other provider.

For Facebook Reels, the START-phase `video_id` is the analytics object and the FINISH-phase `post_id` is the Page post ID used for links and deletion. New queue results preserve both as `videoId` and `remoteId` respectively; only `videoId` is sent to `/{video-id}/video_insights`. Historical rows containing only the old post ID are resolved through the supported Page posts collection by matching the Page post ID and reading the attachment's `target.id` or `media.id`. The deprecated `object_id` field is deliberately excluded from the Graph query.

## Operator enable switches

Optional GitHub Actions repository variables:

- `FACEBOOK_PUBLISHING_ENABLED`: `true` to allow Facebook Page/Reels delivery, `false` to hold Facebook targets while YouTube continues.
- `YOUTUBE_PUBLISHING_ENABLED`: `true` to allow YouTube delivery, `false` to hold YouTube targets while Facebook continues.

Both default to `true` when absent. They do not replace OAuth readiness. A provider target is enabled only when its operator switch and its own credential checks both pass.

The global external-publishing emergency stop is the Admin → Automation setting `video_automation_auto_publish`. Turn it off to stop all external video delivery while leaving internal generation and website publishing enabled. The social worker reads this database setting before claiming queue rows.

## Automated video QA

Every public video target requires a persisted, five-part automated QA result (source, audio, visuals, captions, rights) bound to the current source, content, template version, and media URL. The worker checks it before claim and immediately before each provider call. A missing, failed, stale, or changed QA result holds the video. General-audience and Kids videos may proceed after the five automated checks and exact source/media fingerprint pass. Kids videos additionally require child-safety QA, explicit Kids audience, and complete age-appropriate series metadata; no separate human approval is required. Written-only posts keep their separate reviewed-source path.

## Independent retry behavior

Successful provider post IDs are retained and never republished. An unavailable provider is marked in `unavailablePlatforms` and retried on a later scheduled run without consuming attempts. Facebook auth failures are scoped to Facebook targets. Per-channel attempt ceilings are stored under `platformAttempts`. After Facebook reauthorization, only Facebook failures/attempt counters are cleared; YouTube delivery history is retained.

## Kids catalog metadata reconciliation

A confirmed provider post and its internal video-catalog metadata are separate writes. If the provider succeeds but the catalog compare-and-set fails, the queue row remains the source of the confirmed remote result. The scheduled worker has an opt-in catalog-only reconciliation path controlled by `SOCIAL_KIDS_CATALOG_RECONCILIATION_ENABLED` (default `false`). The production GitHub Actions workflow maps the repository variable of the same name into the worker environment; it remains disabled unless the owner explicitly sets that variable to `true`. The runner executes this catalog-only pass before the Admin auto-publish and `SOCIAL_PUBLISH_ENABLED` gates; those gates pause external queue claims, not catalog reconciliation. The reconciler still respects the video-purge lock. Missing Cloudinary credentials also disable external publishing without preventing this internal-only pass. The flag itself never enables provider delivery. It scans a bounded set of Kids queue rows in `published` or `partial` state whose catalog-sync marker is absent or `pending`, using the independent `SOCIAL_KIDS_CATALOG_RECONCILIATION_AFTER` cutoff against queue `updated_at` rather than the publishing cutoff; this lets a confirmed deletion on an older queue row reopen and repair the catalog mirror. It revalidates the current generation request and automated QA fingerprint, and updates only the internal `videos.metadata.socialPublication` field. When a later provider retry adds a newly confirmed target or advances a previously synced partial snapshot to `published`, the queue's catalog-sync marker is reopened to `pending` and its bounded attempt window is reset; a failed live compare-and-set therefore remains eligible for reconciliation. Manual `held` states are not silently cleared. The worker does not call Facebook/YouTube, republish, delete media, or alter provider posts. Rows that fail approval or exhaust eight sync attempts are held for manual review; do not mark them approved automatically.

## Held rows

A hold is per row and never a pause of publishing. One defective asset is held; the rest of the queue keeps running.

- The hold moves `scheduled_at` to `2099-01-01T00:00:00Z` and records three keys in `metadata`: `heldFromScheduledAt` (the original time, so a release is exact), `heldAt` (when the hold was set) and `holdReason` (why, in plain terms, ending with the release instruction).
- `status` stays `queued`. The row is not cancelled, failed or deleted, and `error_message` stays null, so nothing downstream reads it as a provider failure.
- Release is restoring `scheduled_at` to `metadata.heldFromScheduledAt`. Nothing else needs to change.
- **The table has no `updated_at` trigger.** A held row keeps the `updated_at` it had when it was queued, so anything that sorts or filters by `updated_at` sees a held row exactly as it saw the due row. `metadata.heldAt` is the only marker, and `scheduled_at` at or after 2099 is the reliable test.
- The row still appears in the Admin queue as `queued`. A reader who checks `status` without checking `scheduled_at` will call a held row overdue, and a monitor that reports one is showing the hold, not a new stall.

## Where a publish is recorded

The queue is the only place a publish is recorded. The catalog does not know:

- `videos.metadata.socialPublication` is not written for these posts. On 2026-12-14 the catalog row for a published video had it `null`.
- `social_post_insights` holds one row per platform with `captured_at` and `metrics` only, no publish time.
- There is no per-delivery table in the schema.

`metadata.platformResults` carries, per platform, `ok`, `platform` and a remote id, plus `videoId` for Facebook Reels. It carries **no time on either leg**. The row's `published_at` is a single time for the row and does not identify which leg it belongs to: on 2026-12-14 row `a194a874` read `published_at 18:01:21Z` while the YouTube video had appeared at `11:46:40Z`, and nothing in the record says which leg finished when.

So do not read `published_at` as a per-leg publish time, and do not treat `videos` as a record of when a video went out. Anything that needs per-leg timing needs it written at the moment the leg succeeds.

## Monitoring

- Admin → Social Publishing shows independent connection health cards, a read-only YouTube channel test, Facebook Page test/reconnect, per-channel status totals, and queue filters for YouTube, Facebook, and Facebook Reels.
- YouTube channel profile reads prefer OAuth. When the OAuth token lacks channel-read scope, the health check falls back to the server-only `YOUTUBE_API_KEY` + exact `YOUTUBE_CHANNEL_ID` and reports `public_data_only`; it only displays fields that YouTube exposes publicly. This does not grant private Analytics reports. For owner metrics, reauthorize with `youtube.readonly` and `yt-analytics.readonly`, then rotate the refresh token in Vercel and GitHub Actions.
- The social publisher retries eligible/deferred targets every 15 minutes and after successful generation. It does not sync insights during publishing runs.
- A separate GitHub Actions workflow, `sync-social-insights.yml`, refreshes YouTube public post metrics and Facebook Reels Insights daily; its target is analytics-only and external publishing is disabled.
- Admin analytics reports GA4 site traffic separately from owner-authorized YouTube Analytics and Facebook Reels post insights. Missing provider data is shown as unavailable, not zero.
- A read-only connection test never uploads, edits, or publishes a post.

## Safe recovery

Use the channel-specific connection test and reconnect that provider. The retry action preserves the original target set and skips targets that already have a successful remote ID. Do not override failed QA or retry a large backlog until the provider connection and queue preview have been checked.
## Queue readiness, immediate publishing, and remote deletion

- Admin → Social Publishing separates the active queue from the published-video ledger. The queue shows the exact persisted QA approval state for every generated video, including the automated checklist results, missing checks, fingerprint version, and any reason publication was held.
- A general-audience video is eligible only when the automated source, audio, visuals, captions, and rights checks all pass for the exact MP4. A Kids video also needs passing child-safety QA and complete series metadata; the matching automated QA fingerprint is sufficient and no separate human approval is required. Immediate publishing only advances already eligible queue rows and cannot bypass either gate.
- The “Publish selected now” action moves selected eligible items to the front of the next GitHub Actions run. Facebook Reels provider cooldowns and platform authentication limits still apply; the action does not override provider restrictions.
- The Published Videos view uses only successful per-platform remote IDs saved in `metadata.platformResults`. “Delete from platform” calls the provider API and records each outcome in `metadata.platformDeletions`. It does not remove the ZIKR queue/audit row or the original media object.
- Deletion is independent per platform: a successful YouTube removal stays recorded even if Facebook deletion fails. Rows without a verified remote ID are marked unavailable for safe deletion rather than guessing from titles or timestamps.
- YouTube remote deletion: **enabled only when the stored grant carries `youtube.force-ssl`**. The owner asked for control over what has been published, so the Admin consent flow now requests upload, channel read, analytics read and the delete scope together; the two broader channel scopes (`youtube`, `youtubepartner`) stay rejected by the credential reader and by the workflow readiness check. A credential without `youtube.force-ssl` cannot delete, and the panel then says so instead of offering a button that would fail. Treat the stored refresh token as delete-capable: it can remove any video the channel owns.
- Facebook removal requires the connected Page credential to authorize deletion (normally `pages_manage_posts`). Provider permission/ownership responses are shown per post and are not silently marked as deleted.
- Remote deletion is irreversible on the provider. The UI asks for confirmation on every individual or bulk deletion; queue records and delivery IDs remain for audit.

## Studio access: which Google account

The cloud browser profile holds two Google sessions, and the one that opens first is the wrong one.

- `mohamed.alaa77855@gmail.com` (note the doubled 5) is signed in by default. It has no YouTube channel, so Studio answers "Oops, you don't have permission to view this page" and the channel switcher lists only "Create a channel".
- `mohamed.alaa7785@gmail.com` is the admin account: it owns the ZIKR channel and is the address on the connected Gmail. Studio is only reachable through this one.

To get to Studio, add the admin account as a second session (`https://accounts.google.com/AddSession?service=youtube&continue=https://studio.youtube.com/`) rather than signing the first one out: the other account is the user's own and its session should survive. The admin account has 2-Step Verification on a phone prompt, so a Studio read needs the owner to tap the prompt on their device; a password alone will not get in, and nothing else should be attempted.
