# ZIKR Project Release & Build Status

Last reconciled: 2026-12-21. Android v1.1.24 is the current published release (18 December), built and published from this repository. The production web deployment table below remains the historical 2026-11-16 Vercel baseline; the live site is now served from Cloudflare at zikrmediaofficial.dpdns.org.
Repository: https://github.com/zikrmediaofficial-Main/Zikr  
Production URL: https://zikrmediaofficial.dpdns.org

## Production web deployment

| Item | Verified state |
|---|---|
| Deployed source commit | `26ae58fdd2220897511544e9475eab28979f88f5` |
| Current main commit | `26ae58fdd2220897511544e9475eab28979f88f5` |
| Vercel deployment | `dpl_F8opnXTMke2VhfRSrMUcoLmQUwQw` |
| Deployment state | READY (Production) |
| Production alias | `zikrmediaofficial.vercel.app` |
| Deployment URL | https://zikr-92iom525u-zikr3.vercel.app |
| Deployment created | 2026-11-16 (UTC) |
| Runtime verification | `/api/health` returns HTTP 200 and the exact deployed SHA; core page/API smoke checks return HTTP 200 |

The inspected production deployment is READY and serves `zikrmediaofficial.vercel.app` from the exact current `main` commit. `vercel.json` keeps Git deployments disabled, so future production web releases remain controlled/manual; this review did not trigger a redundant deployment.

## Atomic Android release preparation

The release manager reads all Android, package, footer, and iOS version files from one immutable main commit. It verifies their versions are aligned and fails closed when expected fields are missing, duplicated, or inconsistent.

It creates file blobs, assembles one Git tree, creates one child commit, and advances main once through a non-force fast-forward update. If main changes during preparation, the operation stops instead of overwriting a concurrent update. The semantic tag and Draft Release are bound to the exact created commit SHA.

Regression checks in scripts/verify-release-contract.mjs enforce the Git Data API flow, immutable source snapshot, single-parent commit, non-force ref update, exact tag provenance, absence of sequential Contents API writes, and version alignment across Android/iOS/footer/package.

Implementation commit: https://github.com/zikrmediaofficiall/Zikr/commit/3eeaa292716b09ec42119833659d6c1b7c7f53d3

## Release automation CI

The atomic release-manager fix commit passed:
- GitHub Actions — ZIKR / Quality Gate: SUCCESS.
- GitHub Actions — Supabase Preview: SUCCESS.
- CircleCI — application-build-docs on main: SUCCESS (build 2080).
- CircleCI — config-guard on main: SUCCESS (build 2081).

The v1.1.11 Android tag had one unrelated CircleCI application-build-docs failure (build 2071). Android's own source verification, Supabase production gate, signed build, and guarded publication all passed. The main web build/docs job passed independently; the tag-only web build result did not block or invalidate Android signing/publication.

Pipeline correction: CircleCI application-build-docs is main-only. Semantic Android tags continue to run source-verify, supabase-production-gate, android-rebuild, and the guarded Android release dispatch; they no longer trigger the separate web build/docs job. A regression assertion protects these filters.

## Latest published stable Android release

| Item | Verified state |
|---|---|
| Android version | 1.1.23 |
| Android versionCode | 77 |
| Application ID | `com.zikr.app` |
| Compile / Target SDK | 36 / 36 |
| Release tag | https://github.com/zikrmediaofficial-Main/Zikr/releases/tag/v1.1.23 |
| Tag target commit | `c51bf6758ded700b54e7e1f21e1cab17f857cd0b` |
| Git tag signature | Lightweight tag, **unsigned**; the signing workflow was not used for this release |
| Signing certificate SHA-256 | `8575f54f3d29a887b94b70cf373d86234958e0226bb358fe782691a4e93a481a` (pinned in `android/expected-signer-sha256.txt`) |
| GitHub Release ID | `479060932` |
| Release state | Published |
| Published at | 2026-12-12 01:35:33 UTC |

### Published assets

| Asset | Size | SHA-256 |
|---|---:|---|
| zikr-1.1.23.apk | 32,980,661 bytes | `5dc163a3335164d00ca7619f27106b3a9757b7dda2f7715fb134cd99b665d2cf` |
| zikr-1.1.23.aab | 27,778,760 bytes | `25fd648ae154991799fc66c695812b6a46b62b1c8b8d980e779b6af82ce94fb3` |
| sha256sums | 164 bytes | `077e06c0f57f6b2f296726a6e7af28db6fc902350944d6deb9bd463860593e51` |

Release: https://github.com/zikrmediaofficial-Main/Zikr/releases/tag/v1.1.23

Published downloads:
- [Signed APK](https://github.com/zikrmediaofficial-Main/Zikr/releases/download/v1.1.23/zikr-1.1.23.apk)
- [Signed AAB](https://github.com/zikrmediaofficial-Main/Zikr/releases/download/v1.1.23/zikr-1.1.23.aab)
- [sha256sums](https://github.com/zikrmediaofficial-Main/Zikr/releases/download/v1.1.23/sha256sums)

Verified on the published file, not the build: the certificate inside `META-INF/CERT.RSA` hashes to the pinned digest above; the APK's own manifest reports `versionCode 77`, `versionName 1.1.23`, `package com.zikr.app`; the app bundle is inside the APK (255 files under `assets/public/data/`, including `data/meta.json`); `https://zikrmediaofficial.dpdns.org/api/app-version` serves `1.1.23`; and `/api/download/android` returns HTTP 200 with exactly 32,980,661 bytes.

This release is the one where the app stops loading the website: `capacitor.config.json` sets no `server.url`, and the three release checks that used to require it now fail if it returns.

## Git tag signature and immutable release attestation

The published `v1.1.14` tag is an annotated Git tag object, but its Git object signature is **unsigned**. GitHub reports tag object `a1e3bb90093bd37d56d64f0b4e0c031b8cc5b562` as `verified: false`, reason `unsigned`. It points to source commit `d05598035de7b51ba460a0c2424a58b22b4f4e81`. The Android APK and AAB signatures were verified separately by CircleCI and the GitHub release publisher.

GitHub Release `439960831` is marked immutable. The exact source provenance and all four release assets were checked before publication. This release immutability is separate from a GPG/SSH signature on the Git tag; keep describing the tag itself as unsigned.

Never delete, recreate, or retarget the immutable `v1.1.14` release or tag. To sign future tags, configure an owner-managed GPG/SSH signing key in protected CI secrets and verify the tag signature before publication; do not store signing material in source or public artifacts.

Official verification commands:

```bash
gh release verify-asset v1.1.14 ./app-release.apk
gh release verify-asset v1.1.14 ./app-release.aab
sha256sum -c SHA256SUMS
```

## Current CI ownership

| Responsibility | Owner |
|---|---|
| PR/main source verification | GitHub Actions — ZIKR / Quality Gate |
| Main web build and docs | CircleCI — application-build-docs |
| Android source and Supabase gates | CircleCI — source-verify, supabase-production-gate |
| Android signing build | CircleCI — android-rebuild |
| Android verification and publication | GitHub Actions — publish-android-release-assets.yml |
| Controlled production web deploy | Vercel |
| Video generation / social publishing | GitHub Actions |
| Prayer/source-agent scheduling | Supabase pg_cron and Edge Functions |

## Release safeguards

- Never reuse a published semantic tag for a different source SHA.
- Never place old APK/AAB files under a newer tag.
- Never publish before signature, manifest, metadata, and checksum verification.
- Keep Android, package, footer, and iOS version metadata aligned.
- Never force-update main; abort on concurrent changes during release preparation.
- Do not apply database migrations as part of a metadata-only release update.
