# Zikr deployment checklist

**Canonical production URL:** `https://zikrmediaofficial.vercel.app`

This checklist reflects the current production architecture. GitHub Actions owns repository quality checks, recurring video generation, social publishing, controlled releases, and production smoke verification; CircleCI owns the application build/documentation lane, Android/recovery operations, and English-content scheduling; Vercel is release infrastructure; Supabase owns prayer scheduling.

## Before deployment

| Area | Required verification |
|---|---|
| Repository | Working tree is intentional; `pnpm-lock.yaml` is committed; no secrets or generated files are staged |
| Dependencies | `pnpm install --frozen-lockfile` completes without modifying the lockfile |
| Verification | `pnpm verify` passes locally or through CircleCI |
| Vercel | Project `zikr` uses Next.js and runs the production build gate |
| Supabase | Production project is `ACTIVE_HEALTHY`; local and remote migration versions match |
| Authentication | Supabase redirect URLs and Google OAuth credentials use the canonical production callback `/auth/callback` |
| Secrets | Service-role, OAuth refresh, provider, VAPID, and scheduler secrets exist only in server-side stores |
| GitHub Actions | Verification, recurring video generation, social publishing, and release secrets are configured in the protected production environment |
| CircleCI Android | Android release variables are protected; release branches/tags are used only for release builds |

## Production automation

Video production is owned by GitHub Actions `generate-ai-video.yml` at 03:17, 09:17, 15:17, and 21:17 UTC, with an explicit manual dispatch path. It seeds idempotent, source-locked requests, renders with free Hugging Face providers and deterministic FFmpeg fallback, validates the complete automated QA snapshot, and uploads verified MP4 bytes directly to Cloudinary. Supabase stores queue rows, metadata, approvals, and audit records; generated video files are not staged in Supabase Storage. External social publishing is a separate GitHub Actions worker triggered after successful video generation, by explicit manual dispatch, and by a bounded 15-minute retry drain for deferred targets. A separate daily insights workflow runs with publishing disabled. The publisher performs independent Facebook/YouTube OAuth preflight and revalidates video QA immediately before provider calls. Do not add a Vercel Cron, Supabase video cron, or CircleCI worker for these queues.

## Vercel deployment

Confirm that `vercel.json` uses `pnpm install --frozen-lockfile` and `pnpm build`. Production release authorization is handled through `.github/workflows/release-finalization.yml` with protected production credentials and an explicit `RELEASE` confirmation. Verify that the resulting deployment is `READY`, points to the exact approved `main` commit, and serves `zikrmediaofficial.vercel.app`; then run the separate post-deployment smoke workflow.

The custom production domain must remain reachable for OAuth callbacks. Non-custom preview protection may remain enabled. Do not treat a preview deployment as production evidence.

## CircleCI

The committed `.circleci/config.yml` owns the application build/documentation lane and release-specific recovery operations.

- Source/architecture verification is owned by GitHub Actions `ZIKR / Quality Gate` on PRs and `main`.
- CircleCI `source-verify` runs only as a release/Android prerequisite; it does not duplicate the main quality gate.
- `application-build-docs` produces the certified web build/documentation artifact.
- Android release runs only for release branches/tags and validates signing material.
- Video/social production is not executed by CircleCI.
- Quran audio import is intentionally absent; Quran audio remains externalized.
- Security audit is opt-in through `run_security_audit`.

Protect all production credentials in CircleCI Project or Context environment variables. Do not put secrets in `.circleci/config.yml`.

## Supabase schema and security

Confirm that the production migration ledger contains the same versions as the repository. Do not reset production migration history or create duplicate filenames merely to satisfy preview checks.

Confirm that all public tables holding user or operational data have RLS enabled, that owner policies use `auth.uid()`, that admin policies call the server-side admin helper, and that scheduler tables do not expose private keys or secrets. The service-role key must be used only in protected server environments.

## Authentication and Google OAuth

Verify email sign-in, registration, password recovery, logout, session persistence, and protected-route redirects. Verify Google sign-in from the canonical domain and confirm that the callback returns to the application route, not the Supabase provider callback.

## Critical production smoke checks

Verify the following public or authenticated surfaces after deployment:

```text
/
/auth/login
/auth/register
/quran
/hadith
/duas
/prayer-times
/qibla
/settings
/api/push/public-key
```

## Failure handling

When Vercel fails, inspect build logs and reproduce with `pnpm verify`. When a runtime route fails, inspect the latest deployment's runtime errors and logs, then reproduce the route. When Supabase fails, inspect Edge Function logs, `cron.job_run_details`, RLS policies, and the relevant table rows.

For video/social failures, inspect the GitHub Actions worker, queue row state, FFmpeg step, storage result, and provider response. Do not weaken RLS, remove authentication, or add a second scheduler to make a check pass.

## Release evidence

Record the deployed commit SHA, Vercel deployment URL and state, GitHub worker/release run identifier, CircleCI build artifact identifier, source verification output, migration counts, active cron jobs, recent cron results, and any unresolved advisor warnings.

A deployment is not considered fully validated solely because the Vercel state is `READY`; the smoke checks and scheduler evidence are required as well.

**Last updated:** November 7, 2026

## Known limitation: service worker registration behind bot protection (2026-12-13)

On the production hostname, `fetch("/sw.js")` answers 200 but `navigator.serviceWorker.register("/sw.js")` answers 403 for clients the Cloudflare edge distrusts. Chrome's own netlog shows the failing request: `GET /sw.js` with `Accept: */*` and `Service-Worker: script`, answered 403 in 9 ms by the Cloudflare edge.

It is not this repository. `curl` with the same service-worker request headers answers 200 with `text/javascript`, `src/proxy.ts` excludes any path ending `.js`, and two different same-origin JavaScript paths fail registration the same way, so it is origin-level rather than file-level.

The consequence is the part worth keeping: **the offline pack may not register for those clients while every check stays green.** No gate measures service-worker registration, so a visitor can lose offline support and nothing reports it.

The Free plan's Bot Fight Mode cannot be bypassed with a WAF skip rule, so the only supported fix is a zone-wide bot-protection change, which is a larger decision than this limitation warrants. Re-test before concluding it still holds: a browser that registers successfully on the hostname means it no longer applies.
