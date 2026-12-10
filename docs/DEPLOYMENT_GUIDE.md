# Zikr Project Deployment Guide

## Android release tag signing

`.github/workflows/android-release-signing-preflight.yml` proves that the owner-managed
OpenPGP key can sign a release tag, that the key matches the configured fingerprint, and
that the signer identity is registered and verified on the GitHub owner account.

Those five values are **not configured**, by choice: tag signing is optional for this
project and release tags are therefore unsigned. The preflight reports that as a notice
with a job summary line, skips the validation, and stays green. It fails only when the
values are present and wrong: a key that does not match the fingerprint, an email that
is not attached to a registered key, an unverified email, or a mismatched key id.

To turn signed release tags on, add the five values to the `android-release-signing`
environment and nothing else: secret `ANDROID_RELEASE_TAG_GPG_PRIVATE_KEY`,
`ANDROID_RELEASE_TAG_GPG_PASSPHRASE`, and variables
`ANDROID_RELEASE_TAG_GPG_FINGERPRINT`, `ANDROID_RELEASE_SIGNING_EMAIL`,
`ANDROID_RELEASE_SIGNING_NAME`, `ANDROID_RELEASE_SIGNING_GITHUB_USER`. The job becomes a
gate on the next push to main without anyone editing the workflow.

This preflight covers Git tag signing only. The APK/AAB update signature is a separate
keystore and is not checked here.

## Which repository is canonical

`https://github.com/zikrmediaofficial-Main/Zikr` is the canonical repository, and it is
public. Its `main` is the history that deploys production: the release workflow, the
deploy gate and the live commit all come from there. Deploys run from `main` only, and
`main` is protected: a change reaches it through a pull request that passes the ZIKR
Quality Gate and the four CI mirror checks.

The previous namespace `mohamedalaa7785-afk` was suspended on 2026-12-10. Its repository,
releases, run links and user page all return 404 for every visitor, including us, so any
link naming it is history and cannot resolve.

A retired mirror, `https://github.com/zikrmediaofficiall/Zikr`, still exists with a
different and much older history. Its `main` is not the deployed history and must never
be used to decide what main contains.

A sandbox checkout can have `origin` pointing at the mirror, because the workspace
manages its own remotes. Do not read or diff against `origin/main` in that checkout.
Fetch the canonical repository explicitly and compare against that ref:

```sh
git fetch https://github.com/zikrmediaofficial-Main/Zikr.git main:refs/remotes/zk/main
git diff --stat refs/remotes/zk/main
git rebase refs/remotes/zk/main
```

On 2026-12-09 a check read the mirror's `main` and concluded that the smoke had no CI
bypass header, when the canonical `main` had carried it for weeks. One remote with one
history prevents that class of mistake.

**Latest Update**: Supabase + Vercel sync is configured and ready. Follow steps below to complete the setup.

To ensure the project works correctly on production (Vercel) and with Supabase, follow these steps:

## 1. Supabase Configuration

### Authentication
1. Go to **Authentication → Providers → Google**.
2. Enable Google Provider.
3. Add your **Client ID** and **Client Secret** from Google Cloud Console.
4. In Supabase Auth URL Configuration, keep exactly these three entries and no Vercel aliases:
   - `com.zikr.app://auth/callback`
   - `http://localhost:3000/**`
   - `https://zikrmediaofficial.vercel.app/auth/callback`

### Database
Supabase SQL migrations are the single official database migration path for this project. All deployable SQL lives in `supabase/migrations`. The application does not use Drizzle or a direct PostgreSQL URL at runtime.

Run the canonical database migration command only from an authenticated Supabase CLI environment when migrations are intentionally pending:

```bash
pnpm db:migrate-supabase
```

Do not use any parallel ORM schema-push command for deployment; the canonical Supabase migration chain must remain authoritative.

## 2. Vercel Environment Variables

Add the following variables to your Vercel project settings:

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Your Supabase Anon Key |
| `SUPABASE_SERVICE_ROLE_KEY` | Your Supabase Service Role Key (Keep Secret) |
| `NEXT_PUBLIC_SITE_URL` | Locked production URL: `https://zikrmediaofficial.vercel.app` |
| `AUTH_CALLBACK_URL` | Locked application callback: `https://zikrmediaofficial.vercel.app/auth/callback` |
| `GEMINI_API_KEY` | Optional: For AI features |
| `YOUTUBE_API_KEY` | Optional: For fetching YouTube data |
| `YOUTUBE_CHANNEL_ID` | Optional: YouTube channel ID for the video feed |
| `GEMINI_MODEL` | Optional: Gemini model name, default `gemini-3.1-flash-lite` |

## 3. Pre-deployment Validation

Before deploying, run:

```bash
pnpm deploy:check
pnpm check
pnpm build
```

`pnpm deploy:check` intentionally prints only variable names and pass/fail results; it does not print secret values. Fix any ❌ failures before deploying. ⚠️ warnings identify optional integrations or migration-only values that may still be needed for the full production setup.


## 4. Features Status

- **Quran**: The reader uses the Git-tracked Quran corpus first; Supabase remains the compatibility/content layer where applicable.
- **Tafsir**: Integrated into Ayah detail pages.
- **Hadith**: Connected to live API with pagination.
- **Stories**: Integrated with YouTube embed support.
- **Auth**: Google OAuth and Email/Password ready.

## 5. GitHub Sync
Push the latest changes to your repository:
```bash
git add .
git commit -m "chore: deploy verified source changes"
git push origin main
```
