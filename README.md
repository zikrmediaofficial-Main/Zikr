# ZIKR | ذِكرٌ

## A Premium Islamic Spiritual Platform

ZIKR is an Arabic-first Islamic content and spiritual platform covering Quran, Hadith, Adhkar, Dua, prayer times, Qibla, Islamic stories, Prophets, Companions, Scholars, Kids, audio, radio, articles, videos, memorization, and related tools.

## Current production architecture

- **Web:** Next.js 16 App Router + React 19 + TypeScript
- **UI:** Tailwind CSS 4 and reusable React components
- **Backend:** Next.js Route Handlers/Server Actions
- **Database:** Supabase PostgreSQL with RLS
- **Schema:** Supabase PostgreSQL schema managed exclusively through canonical SQL migrations in `supabase/migrations`
- **AI:** Google Gemini for optional AI-assisted features
- **Media:** Supabase Storage and Cloudinary where required
- **Web deployment:** Vercel
- **Mobile:** Capacitor Android/iOS
- **Automation:** Supabase `pg_cron` owns prayer/source-agent scheduling; GitHub Actions owns quality gates, video generation, social publishing, and controlled releases; CircleCI owns the application build/documentation, Android, Supabase-gate, and English-sync lanes

## Video and social automation

Production video generation uses the verified AI/FFmpeg pipeline in GitHub Actions. Social publishing is a separate event-driven worker consuming only post-activation `social_publish_queue` rows. General-audience videos may proceed after the source-locked five-part automated QA result passes; child-directed Kids videos publish automatically only after all five QA checks pass, child-safety/series metadata is complete, and the exact source/content/template/MP4 fingerprint matches. Unknown or mismatched audiences fail closed. GitHub Actions triggers the publisher after successful generation, with a bounded 15-minute retry drain for provider cooldowns and failed targets. A separate daily workflow refreshes social insights without claiming publishing jobs. CircleCI does not execute either production worker.

## Required runtime configuration

Use `.env.example` as the configuration reference. Production secrets must remain in protected server-side stores and must never be committed.

## Development

Prerequisites: Node.js 22.x and pnpm 9.15.0.

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Useful verification commands:

```bash
pnpm lint
pnpm check
pnpm project:check
pnpm mobile:check
pnpm supabase:migrations:check
pnpm verify
```

`pnpm verify` is the full repository release gate, including mobile, SEO, content, security, lint, types, and the production build. GitHub Actions runs `pnpm verify:pr` for pull requests and the full `pnpm verify` on `main`. Production releases must follow the protected release-finalization workflow and be verified. The Vercel Git auto-deploy setting was not independently verified during this audit and must be confirmed in project settings.

## Database migrations

`supabase/migrations/` is the only canonical deployment migration chain.

```bash
pnpm supabase:migrations:check
pnpm supabase:migrations:replay
```

Never reset production migration history just to reconcile a preview or local branch.

## Repository structure

```text
src/app/              Next.js routes, pages and API handlers
src/components/       Reusable UI and feature components
src/lib/              Shared infrastructure, Supabase clients, types and utilities
src/features/         Canonical domain feature modules
supabase/             Supabase config, functions and canonical migrations
scripts/              Verification, imports and recovery tooling
android/              Capacitor Android project
ios/                  Capacitor iOS project
mobile/               Mobile configuration/assets
public/               Public static assets and offline/PWA files
.github/              GitHub Actions quality gates, releases and automated video workflows
.circleci/            Secondary/recovery CI configuration
```

## Information architecture

The canonical public section map lives in `src/lib/navigation/catalog.ts`. The `/sections` route is the single navigation index for public sections; `/audio` is the unified visitor audio library. New public sections must be added to the catalog and pass `pnpm information-architecture:check`.

## Security

The project uses Supabase RLS, server-side service-role boundaries, protected OAuth credentials, HTTPS, security headers, and external verification gates. Never expose service-role keys, refresh tokens, page access tokens, or scheduler secrets to client code.

## Release process

Current published Android release: [`v1.1.17`](https://github.com/zikrmediaofficiall/Zikr/releases/tag/v1.1.17).
Those v1.1.17 artifacts were published on the previous repository; the links below still name it because that is where the files are. Releases cut from this repository will point here.

- Application version: `1.1.17`
- Android versionCode: `71`
- Application ID: `com.zikr.app`
- Compile / target SDK: `36`
- Canonical tag: `v1.1.17`
- Tag target commit: [`5b7eaed3a796afcab11aefdf978351f32a1b3dc1`](https://github.com/zikrmediaofficiall/Zikr/commit/5b7eaed3a796afcab11aefdf978351f32a1b3dc1)
- Download: [Signed APK](https://github.com/zikrmediaofficiall/Zikr/releases/download/v1.1.17/app-release.apk) · [Signed AAB](https://github.com/zikrmediaofficiall/Zikr/releases/download/v1.1.17/app-release.aab) · [Checksums](https://github.com/zikrmediaofficiall/Zikr/releases/download/v1.1.17/SHA256SUMS) · [Release metadata](https://github.com/zikrmediaofficiall/Zikr/releases/download/v1.1.17/release-metadata.json)
- Release evidence and provenance: [`docs/releases/1.1.17.md`](./docs/releases/1.1.17.md)

Before preparing the next Android release:

```bash
pnpm verify:pr
pnpm mobile:check
```

Production web deployment is controlled through `.github/workflows/release-finalization.yml`. Android release uses one semantic tag (`vX.Y.Z`), CircleCI for the signed build, and GitHub Actions for release-asset verification/publication.

The immutable `v1.1.17` release was published on 2026-11-21. GitHub verifies its annotated tag signature (`verified=true`, `reason=valid`); the APK/AAB assets and release metadata are published with SHA-256 digests. See `RELEASE_STATUS.md` for the exact asset sizes and digests.

## Support

- Website: https://zikrmediaofficial.dpdns.org
- Repository: `zikrmediaofficial-Main/Zikr`
- Issues: use GitHub Issues for reproducible bugs and feature requests

## License

MIT
