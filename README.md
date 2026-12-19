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
pnpm build:image-variants   # once, and again whenever a source image changes
pnpm dev
```

Images are served through the custom loader in `src/lib/images/loader.ts`, which reads
`src/lib/images/variant-manifest.json`. A fresh clone that skips `pnpm build:image-variants` has an
empty manifest, and local images fall back to their originals until it runs. The deploy runs the
same script before the build, so production is never served without variants.

Run the generated database inventory before type-checking. `src/features/admin/omnis/db-inventory.generated.json`
is derived and gitignored, and the type step imports it, so a fresh clone that skips this step
type-checks against a missing module and reports five errors in
`src/app/(admin)/admin/omnis/database/page.tsx` that are not real. The quality gate runs this first,
which is why CI is green while a clean local tree is not.

```bash
node scripts/generate-db-inventory.mjs
```

### Open the dev server at localhost, not 127.0.0.1

Next blocks its own dev resources across origins, so a page loaded from
`http://127.0.0.1:3000` serves its server HTML but never hydrates: the nav
renders, client components stay empty, and a page that waits on data sits on its
loading text indefinitely with nothing in the console. On 13 December 2026 this
cost two separate lanes an evening of measuring a page that was working.

If a page looks dead in development, check the hostname before the code. To
allow another host deliberately, add it to `allowedDevOrigins` in
`next.config.ts` and restart the server.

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

Current published Android release: [`v1.1.23`](https://github.com/zikrmediaofficial-Main/Zikr/releases/tag/v1.1.23).

- Application version: `1.1.24` (in preparation; the published release below is `1.1.23`)
- Android versionCode: `77`
- Application ID: `com.zikr.app`
- Compile / target SDK: `36`
- Canonical tag: `v1.1.23`
- Tag target commit: [`c51bf6758ded700b54e7e1f21e1cab17f857cd0b`](https://github.com/zikrmediaofficial-Main/Zikr/commit/c51bf6758ded700b54e7e1f21e1cab17f857cd0b)
- Download: [Signed APK](https://github.com/zikrmediaofficial-Main/Zikr/releases/download/v1.1.23/zikr-1.1.23.apk) · [Signed AAB](https://github.com/zikrmediaofficial-Main/Zikr/releases/download/v1.1.23/zikr-1.1.23.aab) · [Checksums](https://github.com/zikrmediaofficial-Main/Zikr/releases/download/v1.1.23/sha256sums)
- Release evidence and provenance: [`docs/releases/1.1.23.md`](./docs/releases/1.1.23.md)

Before preparing the next Android release:

```bash
pnpm verify:pr
pnpm mobile:check
```

Production web deployment is controlled through `.github/workflows/release-finalization.yml`. Android release uses one semantic tag (`vX.Y.Z`), CircleCI for the signed build, and GitHub Actions for release-asset verification/publication.

`v1.1.23` was published on 2026-12-12 from this repository. The APK and AAB are signed with the identity pinned in `android/expected-signer-sha256.txt`, which the build workflow checks before it uploads anything. The `v1.1.22` Git tag itself is a lightweight, unsigned tag, and this file says so rather than implying otherwise. See `RELEASE_STATUS.md` for the exact asset sizes and digests.

## Support

- Website: https://zikrmediaofficial.dpdns.org
- Repository: `zikrmediaofficial-Main/Zikr`
- Issues: use GitHub Issues for reproducible bugs and feature requests

## License

MIT
