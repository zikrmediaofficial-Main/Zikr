# ZIKR Environment Variables

Last reconciled: **2026-12-02**

This document describes the current environment contract for the web application, GitHub Actions/background workers, CircleCI recovery jobs, and Supabase Edge Functions.

Secret values are never stored in Git. This repository documents variable **names, ownership, scope, and validation rules** only.

## 1. Canonical web/runtime variables

These are the environment variables required by the Next.js application.

| Variable | Scope | Required | Notes |
|---|---|---:|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Yes | Canonical project: `https://zqtssvlvmkzeeyqghqfk.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Yes | Public/publishable Supabase client credential |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only | Yes | Never expose to browser/client code |
| `NEXT_PUBLIC_SITE_URL` | Public | Yes | Locked canonical origin: `https://zikrmediaofficial.dpdns.org` |
| `AUTH_CALLBACK_URL` | Server/config | Yes | Locked application callback: `https://zikrmediaofficial.dpdns.org/auth/callback` |

The application treats `NEXT_PUBLIC_SUPABASE_ANON_KEY` as the browser-facing canonical name. `SUPABASE_ANON_KEY` is retained only as a server/worker compatibility alias.

## 2. Optional application integrations

| Variable | Scope | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | Server | Gemini AI |
| `GEMINI_MODEL` | Server | Gemini model override; current default is `gemini-3.1-flash-lite` |
| `GEMINI_FALLBACK_MODEL` | Translation workers | Optional fallback model; defaults to `gemini-3.5-flash-lite` when the primary provider is temporarily unavailable |
| `HADITH_API_BASE_URL` | Server | External Hadith fallback |
| `CLOUDINARY_CLOUD_NAME` | Server | Cloudinary account |
| `CLOUDINARY_API_KEY` | Server | Cloudinary API |
| `CLOUDINARY_API_SECRET` | Server | Cloudinary secret |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | Public | Google Analytics |
| `NEXT_PUBLIC_GTM_ID` | Public | Google Tag Manager |
| `GOOGLE_CLIENT_ID` | Server | Optional GA4 OAuth client ID; not Google sign-in |
| `GOOGLE_CLIENT_SECRET` | Server | Optional GA4 OAuth client secret |
| `GA4_REFRESH_TOKEN` | Server | GA4 read-only OAuth refresh token |
| `GA4_PROPERTY_ID` | Server | Numeric GA4 property ID |
| `NEXT_PUBLIC_ADSENSE_CLIENT` | Public | AdSense publisher identifier |
| `NEXT_PUBLIC_KIDS_ANALYTICS_ENABLED` | Public | Kids game analytics opt-in; default `false`, enable only after consent/CMP review |
| `AI_GATEWAY_API_KEY` | Server | Optional Vercel AI Gateway path; no current core-runtime requirement |

## 3. YouTube / Facebook publishing

YouTube:

- `YOUTUBE_API_KEY`
- `YOUTUBE_CHANNEL_ID`
- `YOUTUBE_CLIENT_ID`
- `YOUTUBE_CLIENT_SECRET`
- `YOUTUBE_UPLOAD_PRIVACY` — visibility for automatic video uploads (`public`, `unlisted`, or `private`; defaults to `public`).

`YOUTUBE_REFRESH_TOKEN` is a legacy environment name retained for compatibility only. The current runtime does **not** read it and does not use it as a fallback. YouTube analytics and publishing use scope-verified credentials stored server-side in Supabase's `youtube_oauth_credentials` table. Connect or reconnect the channel through Admin → Social; the OAuth callback stores the granted scopes and channel identity. Do not copy refresh tokens into Vercel variables or GitHub Actions.

YouTube remote deletion requires `youtube.force-ssl` in the stored grant. The Admin consent flow requests it, and the panel offers a delete button only when the stored credential proves it. A token without that scope cannot delete a video.

The standard Admin connection requests upload, channel-read, and analytics-read scopes. Remote YouTube deletion requires a separate destructive scope (`youtube.force-ssl`, `youtube`, or `youtubepartner`) that the standard connection does not request. Remote deletion therefore remains fail-closed until a separately approved, explicit-consent flow is implemented. Never broaden the standard publishing credential to include destructive scopes.

The channel connection check can read public channel name/statistics using the server-only `YOUTUBE_API_KEY` and exact `YOUTUBE_CHANNEL_ID`. This public fallback does not grant private YouTube Analytics access; owner analytics requires the stored credential to include `youtube.readonly` and `yt-analytics.readonly` scopes, then reconnecting through Admin → Social so Supabase stores the new scope set.

Facebook / Meta:

- `FACEBOOK_APP_ID`
- `FACEBOOK_APP_SECRET`
- `FACEBOOK_PAGE_ID`
- `FACEBOOK_PAGE_ACCESS_TOKEN`
- `SOCIAL_PUBLISH_FACEBOOK_ENABLED` (runtime gate; Facebook publishing requires a valid OAuth-managed Page connection in Supabase and the Admin setting)
- `FACEBOOK_GRAPH_API_VERSION` (current default: `v26.0`)

Native social:

The canonical Meta variable name is `FACEBOOK_GRAPH_API_VERSION`. `META_GRAPH_API_VERSION` is retired.

Manual written-content generation uses `WRITTEN_CONTENT_ALLOW_KIDS` (default `false`). The scheduled generator explicitly enables Kids source selection; admin-triggered `auto` or `kids` requests pass `true` only when the caller has `kids.manage`. A social-only manager's automatic selection and legacy backfill remain general-audience only.

When `SOCIAL_KIDS_CATALOG_RECONCILIATION_ENABLED=true`, the scheduled social worker may retry catalog metadata synchronization for Kids queue rows in `published` or `partial` state. It revalidates the linked generation request and current human-approval fingerprint before writing. If a later provider retry changes a previously synced partial snapshot, the queue marker is reopened to `pending` so a failed live catalog update remains retryable; manual `held` states remain owner-controlled. Blocked rows are held for owner review. The flag does not itself enable external delivery or call providers. The catalog reconciliation runs before the external publishing gate: the Admin auto-publish and `SOCIAL_PUBLISH_ENABLED` checks control provider queue claims only. The catalog-only pass still respects the video-purge lock and remains disabled unless this flag is explicitly `true`; missing Cloudinary credentials disable provider publishing without aborting this internal reconciliation. The reconciliation cutoff is independent of `SOCIAL_PUBLISH_AFTER`: `SOCIAL_KIDS_CATALOG_RECONCILIATION_AFTER` defaults to `1970-01-01T00:00:00.000Z` and filters by queue `updated_at`, so a deletion or other later metadata change on an older post can still be reconciled.

## 4. Video worker contract

Production video generation is owned by GitHub Actions `generate-ai-video.yml`. Social publishing is owned by GitHub Actions `publish-social.yml`. CircleCI does not execute either production worker. The protected production social workflow sets `SOCIAL_PUBLISH_ENABLED=true` only for its job, then validates each provider independently against OAuth-managed Supabase credentials and required secrets. If neither provider is ready, it sets `SOCIAL_PUBLISH_ENABLED=false` in the job environment and claims no queue rows. Facebook requires an enabled, connected Page credential, a Page ID, a non-expired credential, and the required Pages publishing/insights scopes. YouTube requires the client ID/secret and a stored OAuth credential with `youtube.upload`, `youtube.readonly`, and `yt-analytics.readonly` scopes, plus a usable refresh token. The repository `.env.example` is deliberately safer for local development and keeps external publishing disabled by default; it is not the production workflow configuration.

Worker/runtime configuration includes:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_SITE_URL`
- `GEMINI_API_KEY`
- `GEMINI_MODEL`
- `AUTO_VIDEO_ENABLED`
- `AUTO_VIDEO_BATCH_SIZE`
- `AUTO_VIDEO_SECONDS`
- `DAILY_VIDEO_TARGET`
- `VIDEO_DAILY_LIMIT`
- `VIDEO_AUTOMATION_DRY_RUN`
- `VIDEO_AI_ENABLED`
- `VIDEO_AI_ATTEMPTS_PER_RUN` (fallback only; the Admin `video_automation_ai_attempts_per_run` database setting takes precedence after runtime settings are loaded, bounded from 0 to 4)
- `VIDEO_PROVIDER_ORDER`
- `CLIP_LIBRARY_ENABLED` — enables the existing approved, muted, rights-reviewed Cloudinary clip fallback after both Hugging Face providers; production workflow sets it to `true`, local `.env.example` default is `false`.
- `HF_WAN_VIDEO_ENABLED`
- `HF_LTX_FAST_VIDEO_ENABLED`
- `HF_WAN_SPACE`
- `HF_LTX_FAST_SPACE`
- `HF_TOKEN`
- `HF_VIDEO_PYTHON`
- `VIDEO_TEMPLATE_VERSION`
- `VERIFY_VIDEO_RUNTIME_TOOLS`
- `BACKGROUND_JOB_TARGET`
- `AUTO_VIDEO_PUBLISH_ENABLED`
- `AUTO_VIDEO_PUBLISH_REQUIRES_APPROVAL`
- `SOCIAL_PUBLISH_ENABLED`
- `SOCIAL_KIDS_CATALOG_RECONCILIATION_ENABLED` — optional catalog-only reconciliation for already-published, currently human-approved Kids videos; default `false`. It updates internal catalog metadata only, never calls Facebook/YouTube, and scans at most 100 rows per run.
- `SOCIAL_KIDS_CATALOG_RECONCILIATION_AFTER` — optional ISO-8601 lower bound for the queue row's `updated_at` during catalog-only reconciliation; defaults to `1970-01-01T00:00:00.000Z` and is independent of the publishing cutoff.
- `COMFYUI_ENABLED`
- `COMFYUI_BASE_URL`
- `COMFYUI_TIMEOUT_MS`
- `COMFYUI_MODEL`
- `COMFYUI_WAN_WORKFLOW_JSON`
- `COMFYUI_LTX_WORKFLOW_JSON`
- `FREE_VIDEO_PROVIDER_ENABLED`
- `FREE_VIDEO_PROVIDER_URL`
- `FREE_VIDEO_PROVIDER_ALLOWED_HOSTS` (comma-separated HTTPS hostnames for provider media CDNs; the API endpoint host is trusted by default)
- `FREE_VIDEO_PROVIDER_TOKEN`
- `VIDEO_MAX_RETRIES`
- `SOCIAL_MAX_RETRIES` (optional; capped at 8, default 5)
- `VIDEO_STALE_AFTER_MINUTES`
- `VIDEO_DEFAULT_FORMAT`
- `VIDEO_DEFAULT_DURATION`
- `VIDEO_TIMEZONE`
- `SOCIAL_BACKGROUND_BATCH_SIZE`
- `INTERNAL_JOB_SECRET`

Optional immediate queue-failure alerts:

- `ADMIN_QUEUE_ALERT_WEBHOOK_URL` — server/worker-only destination for JSON alerts.
- `ADMIN_QUEUE_ALERT_WEBHOOK_SECRET` — optional shared secret sent as `X-Zikr-Alert-Secret`.
- `RESEND_API_KEY` — optional Resend API key for email delivery.
- `ADMIN_QUEUE_ALERT_EMAIL_TO` — comma-separated supervisor recipients.
- `ADMIN_QUEUE_ALERT_EMAIL_FROM` — verified sender address.

The worker records an idempotency key in `admin_queue_alert_deliveries`, so the same
failure set is not sent repeatedly. If a configured channel fails, the delivery stays
retryable and the error is retained in Supabase.

Optional Arabic TTS worker overrides:

- `ARABIC_TTS_VOICE`
- `ARABIC_TTS_RATE`
- `ARABIC_TTS_PITCH`

YouTube feed synchronization is read-cache based; the retired internal sync endpoint and its secret are no longer part of the production contract.

## 5. Supabase Edge Function contract

### prayer-notification-worker

Required through the Supabase runtime:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Optional:

- `PUSH_CONTACT`

The scheduler secret and VAPID private material are intentionally stored in the private `push_runtime_settings` data path and are not repository variables.

### source-verified-content-agent

Required:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Sunnah.com ingestion additionally requires:

- `SUNNAH_API_KEY` — private Supabase Edge Function secret. Sunnah.com expects this credential in the `X-API-Key` request header. Request access from [Sunnah.com API maintainers](https://github.com/sunnah-com/api/issues/new?template=request-for-api-access.md&title=Request%20for%20API%20access); do not place the key in Git, browser variables, or Vercel's public environment.

External source credentials are resolved from the production `content_agent_sources.api_key_secret_name` values. Sunnah queue rows are created as `pending`, retain the original source URL and grading metadata, and are never auto-published by this worker. The API's `next` page cursor is persisted in `content_agent_sources.pagination_page`, one page per daily run.

### spiritual-ai

The current Edge Function does not require a separate external API secret; it is protected by JWT.

### health

No project secret is required.

The legacy `sync-youtube-facebook` Edge Function has been retired from the runtime tree. It is not part of the active production `supabase/config.toml` function set, and social publishing is now owned by GitHub Actions `publish-social.yml` through `social_publish_queue`.

## 6. CI/CD ownership

### GitHub Actions

Current production roles:

- `quality-gate.yml`: PR/main source verification
- `release-finalization.yml`: controlled production deployment through the Vercel CLI
- `release-finalization.yml`: manual release, deploys through Cloudflare and runs the post-deploy production smoke
- `generate-ai-video.yml`: recurring + manual production video generation
- `publish-social.yml`: recurring + manual YouTube/Facebook publishing through `social_publish_queue`
- `supabase-production-health.yml`: production Supabase health probe
- `urgent-video-dispatcher.yml`: deliberate video dispatch recovery only
- `english-content-sync.yml`: protected, bounded English synchronization. CircleCI remains the primary daily run; GitHub provides a scheduled backup and a path-filtered `main` trigger for the Quran/English-sync importer and provenance migration.
- `global-localization-verify.yml`: retired; its checks remain in the quality gate

GitHub Actions production secrets for video/social are bound through the protected `production` environment. Secret values are not stored in Git.

### CircleCI

CircleCI owns the primary production web application build artifact, build/release documentation artifact, Android release builds, Supabase release gates, and daily English content sync. The protected GitHub English workflow is a bounded backup (scheduled and path-filtered to reviewed translation changes on `main`). Neither CI lane owns video generation or social publishing.

Android release additionally requires:

- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`
- `GH_TOKEN`

## iOS Universal Links

- `IOS_ASSOCIATED_DOMAIN_APP_ID` — server-only App ID in the exact `<APPLE_TEAM_ID>.<BUNDLE_ID>` format used by the iOS Associated Domains entitlement. It populates `/.well-known/apple-app-site-association`; without it the endpoint intentionally returns no app association. This is not a web-runtime requirement, but it is required before iOS Universal Link/OAuth return-to-app acceptance. Configure the real Apple Team ID and bundle identifier in Vercel Production, then redeploy so the statically generated association file is refreshed.
- `ANDROID_APP_LINKS_SHA256` — public SHA-256 signing-certificate fingerprint used by `/.well-known/assetlinks.json`; it must match the certificate used for the distributed Android build.

## 7. System-managed Vercel variables

These are not application secrets and should not be manually provisioned just to make the application work:

- `VERCEL`
- `VERCEL_ENV`
- `VERCEL_GIT_COMMIT_SHA`
- `VERCEL_GIT_COMMIT_REF`
- `NODE_ENV`

## 8. Retired variables

The deployment validator rejects the legacy public Google client ID and warns on direct Postgres connection variables:

- `DATABASE_URL`
- `POSTGRES_URL`
- `POSTGRES_PRISMA_URL`
- `POSTGRES_URL_NON_POOLING`
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID`

`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are not retired: they are server-only OAuth client credentials for optional GA4 reporting, not Google sign-in. GA4 also requires `GA4_REFRESH_TOKEN` and numeric `GA4_PROPERTY_ID`. If any GA4 credential is missing, the reporting panel remains `not_configured`. Google sign-in continues to use Supabase Auth and `NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID`. For Android native Credential Manager builds, define `NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID` in the build environment; it is a public OAuth client ID, not a secret. Store-release readiness checks require it, while ordinary web deployments may continue to use the browser OAuth fallback.

Do not provision a direct Postgres application URL. Database schema changes are managed through Supabase migrations and Supabase client/API access.

## 9. Validation

Run:

```bash
pnpm deploy:check
pnpm auth:check
pnpm canonical:check
pnpm native-social:check
pnpm hygiene:check
```

The deployment environment validator checks:

- required variable presence;
- canonical production URL;
- canonical Supabase URL;
- callback URL shape;
- Facebook Graph API version format;
- retired environment names;
- Supabase Auth reachability.

The repository does **not** contain or print production secret values.

## 10. Supabase/Vercel binding status

The linked Vercel project already contains the required Supabase runtime variable names, and its configured URLs point to `https://zqtssvlvmkzeeyqghqfk.supabase.co`. Secret values were not printed or changed.

The current production contract is aligned around:

- Supabase project `zqtssvlvmkzeeyqghqfk`;
- canonical site `https://zikrmediaofficial.dpdns.org`;
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` as the browser-facing key;
- `SUPABASE_SERVICE_ROLE_KEY` as the server-only key;
- GitHub Actions as the sole owner of video generation and social publishing;
- CircleCI as the primary application build/documentation, Android release, Supabase gate, and English-sync lane, with the protected GitHub English workflow as a scheduled and path-filtered backup.

A read-only check against that target passed for Auth settings, `quran_surahs`, `kids_games`, and `kids_content`. It found two schema gaps: `content_library.summary_en` is missing, and `public.content_translation_queue` is absent. Treat schema reconciliation as incomplete until these are reviewed and migrated.

Google sign-in is handled by Supabase Auth and the public client uses `NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID`. The server-only `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are used by the optional GA4 reporting integration, which also requires `GA4_REFRESH_TOKEN` and `GA4_PROPERTY_ID`; never expose these credentials through a `NEXT_PUBLIC_*` variable.

As of October 9, 2026, a fresh production schema query confirmed that `public.content_library.summary_en` and `public.content_translation_queue` both exist. The earlier schema-gap note has been reconciled; it is no longer a current production gap. The current Supabase Security Advisor still warns that leaked-password protection is disabled, and the Performance Advisor reports 68 unused indexes (informational; review query workload before removal).

The active Supabase health workflow is pinned to the canonical production target. Historical documentation may still mention retired project refs, but active runtime and workflow configuration must remain on `zqtssvlvmkzeeyqghqfk`. Any future database-target change must use a reviewed forward migration or configuration change rather than rewriting applied migration history.

## Security rules

Never commit:

- Supabase service-role keys;
- YouTube client secrets or refresh tokens;
- Facebook page access tokens;
- Gemini keys;
- Hugging Face tokens;
- Android signing material;
- internal job/webhook secrets;
- VAPID private keys.

Only placeholders and variable names belong in repository documentation.

## 11. Vercel environment audit — 2026-11-01

Read-only verification of the connected production Vercel project confirmed these exact runtime values:

- `NEXT_PUBLIC_SUPABASE_URL=https://zqtssvlvmkzeeyqghqfk.supabase.co`
- `NEXT_PUBLIC_SITE_URL=https://zikrmediaofficial.dpdns.org`
- `AUTH_CALLBACK_URL=https://zikrmediaofficial.dpdns.org/auth/callback`

The following variables were found in Vercel and are cleanup candidates after confirming ownership:

- Android signing material: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. These belong in the protected CircleCI `android-signing` context only.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are server-only GA4 OAuth credentials, not obsolete Google sign-in variables. GA4 also requires `GA4_REFRESH_TOKEN` and `GA4_PROPERTY_ID`; keep the credentials server-only when GA4 reporting is enabled. Google web/native sign-in uses Supabase Auth and `NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID`.
- Retired/stale application variables: `VIDEO_AUTO_PUBLISH`, `SOCIAL_SYNC_SECRET`.
- `POSTGRES_URL`, `POSTGRES_PRISMA_URL`, `POSTGRES_URL_NON_POOLING`, `POSTGRES_HOST`, `POSTGRES_DATABASE`, `POSTGRES_USER`, `POSTGRES_PASSWORD` are integration-managed database connection variables. They are not used by the Next.js runtime; **review their Vercel/Supabase integration ownership before removal** and do not delete them blindly.

Do not remove `ANDROID_APP_LINKS_SHA256`; it is read by the Android asset-links route. Do not remove `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`, or `FACEBOOK_PAGE_ID`; the server-side Facebook OAuth connect/callback uses them. `FACEBOOK_PAGE_ACCESS_TOKEN` is read only by the explicit Admin server-token adoption flow, which validates and imports it into `social_platform_credentials`; outbound publishers read the managed database credential, not the Vercel environment token. Keep it only while that adoption flow is in use. The GitHub dispatch/release tokens remain required by the admin release manager.

The connected Vercel actions available to this repair session can list, read, create, and edit project environment variables, but do not expose a delete operation. Therefore the obsolete variables above have been identified but not removed in this pass. Remove them from Vercel Project Settings → Environment Variables, preserving the separate CircleCI context and GitHub repository/environment secrets. Never copy secret values into Git or this document.

## Quran video recitation alignment

These optional settings must refer to the same human reciter:

- `QURAN_VIDEO_RECITER_CODE`: code in `public.quran_reciters` used to verify the canonical full-surah audio catalogue.
- `QURAN_AYAH_AUDIO_RECITER_CODE`: reciter actually served by the per-ayah audio endpoint.
- `QURAN_AYAH_AUDIO_BASE_URL`: per-ayah MP3 base URL for that reciter; default is the Alafasy endpoint.

The code defaults both reciter identifiers to `alafasy` and rejects a mismatch before a Quran video source can be accepted. Do not change only one variable. The `quran_audio` table currently stores full-surah records, so the per-ayah endpoint is a separate provider and must be verified as the same reciter.

## Social publishing readiness flags

The production Admin Social connection/readiness check reads these explicit server-only flags through `getServerEnv()`:

- `SOCIAL_PUBLISH_FACEBOOK_ENABLED=true` enables Facebook Page and Reels readiness.
- `SOCIAL_PUBLISH_YOUTUBE_ENABLED=true` enables YouTube upload readiness.

Set these only in the intended environment after the platform credentials and channel/page connection have been verified. Missing values default to `false`; this prevents the dashboard from claiming a platform is ready when its publishing gate is off. GitHub Actions publishing workflows still apply their own environment-level provider readiness checks.

## Where the secrets live now: the admin vault

`/admin/secrets` is the register of every variable the application or its jobs read, and the place the values are kept. Three rules hold there:

1. **Encrypted at rest.** Values are stored in `public.admin_secrets` as AES-256-GCM ciphertext. The service role is the only role with access; there is no anon or authenticated policy. The screen shows names, purposes and status, never values, and no value reaches a log line or an error message.
2. **Read automatically.** `src/lib/secrets/secret-resolver.ts` returns a stored value first and the environment second, so a value rotated on the screen takes effect without a redeploy, and an un-migrated deployment keeps working.
3. **Filled on sign-in.** When an admin with `settings.manage` signs in, `src/lib/secrets/secret-sync.ts` copies every registered variable that exists in the environment and has no stored row. It is insert-only: an existing stored value is never rewritten, so a login cannot revert a rotation. Runs are logged by name and count in `admin_secret_sync_runs`, and only when a run stored something or was blocked.

### The master key does not live only on the host

`ZIKR_SECRETS_KEY` (32 bytes, base64 or hex) encrypts the stored values. If it existed only in the hosting environment, moving host would make every stored value unreadable, which defeats the point of storing them. So a copy of the master key is sealed into `public.admin_vault_keys`, wrapped with a key derived from `SUPABASE_SERVICE_ROLE_KEY` through HKDF-SHA256. The wrapper key is never stored.

Boot order in `src/lib/secrets/master-key.ts`:

1. `ZIKR_SECRETS_KEY` from the environment, when present.
2. Otherwise the sealed row, opened with the service-role key.

After a host change, reopening the vault needs only the Supabase URL and the service-role key, both of which come from the Supabase account itself. A dump of `admin_vault_keys` alone opens nothing. The sealed copy wraps the same 32 bytes, so values written before the change keep decrypting; nothing is re-encrypted and no key version is tracked.

Two variables must still exist in the hosting environment, because they are read before the vault can be opened: `SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`) and `SUPABASE_SERVICE_ROLE_KEY`. Both are recoverable from the Supabase dashboard, so neither is a single point of loss in practice.

`ZIKR_SECRETS_KEY` itself is never stored in the vault it opens, and the sync never copies it.

### Moving to another Supabase project

The seal records the project ref and a short fingerprint of the key that wrapped it, so the screen can say which project a store belongs to instead of failing opaquely.

1. Restore the database, including `admin_secrets` and `admin_vault_keys`, into the new project.
2. Point `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` at the new project, and keep the previous service-role key to hand.
3. Open `/admin/secrets`. It reports that the store was sealed under the old project and that the current project is the new one.
4. Paste the previous service-role key into the re-seal field. The server opens the old seal with it, wraps the same 32-byte master key under the new key, and rewrites the row. Every stored value keeps decrypting untouched, and the previous key is used in memory only: never stored, never logged.
5. If the previous project or its key is gone, re-sealing is impossible. The saved copy of the master key is then the only route: set `ZIKR_SECRETS_KEY` to it on the new host and the vault opens with no re-seal at all.

### The plaintext export

`/admin/secrets` can produce one file with every key in it, and it is the copy that survives the project: if the site, the host or the database is gone, these values rebuild it.

- It requires an admin session with `settings.manage` **and** re-authentication immediately before the download: the password, or a sign-in that happened in the last five minutes. An older session is refused, so a stolen cookie is not enough on its own.
- The file exists in memory for that one response and nowhere else: no row, no bucket, no temp file, no log line. The response is `no-store`, and the filename is timestamped (`zikr-keys-YYYYMMDD-HHMMSS.txt`) so two exports never overwrite each other.
- One audit row in `admin_secret_exports` records that an export happened, when, and how many keys. It has no column for a key name and no column for a value.
- The file carries a header saying it holds live credentials, that anything reading it can act as the owner, and that it belongs in a password manager rather than a folder or a chat.

### Keys that cannot be regenerated

The Android release set (`ANDROID_RELEASE_KEYSTORE_BASE64`, `ANDROID_RELEASE_KEYSTORE_PASSWORD`, `ANDROID_RELEASE_KEY_PASSWORD`, `ANDROID_RELEASE_KEY_ALIAS`, `ANDROID_RELEASE_TAG_GPG_PRIVATE_KEY`, `ANDROID_RELEASE_TAG_GPG_PASSPHRASE`) is flagged on the screen as irrecoverable. Losing the keystore or its passwords ends the ability to update the Play listing permanently, so these are the first values to store and the last to touch.
