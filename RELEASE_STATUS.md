# ZIKR Project Release & Build Status

Last reconciled: 2026-12-11. Android v1.1.22 is the current published release, built and published from this repository. The production web deployment table below remains the historical 2026-11-16 Vercel baseline; the live site is now served from Cloudflare at zikrmediaofficial.dpdns.org.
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
| Android version | 1.1.22 |
| Android versionCode | 76 |
| Application ID | `com.zikr.app` |
| Compile / Target SDK | 36 / 36 |
| Release tag | https://github.com/zikrmediaofficial-Main/Zikr/releases/tag/v1.1.22 |
| Tag target commit | `c2626041ec86a55e1c730e6ae2b80c2f401ca68c` |
| Git tag signature | Lightweight tag, **unsigned**; the signing workflow was not used for this release |
| Signing certificate SHA-256 | `8575f54f3d29a887b94b70cf373d86234958e0226bb358fe782691a4e93a481a` (pinned in `android/expected-signer-sha256.txt`) |
| GitHub Release ID | `478328321` |
| Release state | Published |
| Published at | 2026-12-11 14:39:14 UTC |

### Published assets

| Asset | Size | SHA-256 |
|---|---:|---|
| zikr-1.1.22.apk | 30,151,201 bytes | `9f34d66a88107cd7d098c8a96e2f24de36feab37ae2a77330050efb483e2ef9d` |
| zikr-1.1.22.aab | 24,946,716 bytes | `2e5298a005a0a29c8e1129f16b743e4b0f3f2ba8168bbd94364ef81d0adaccbe` |
| sha256sums | 164 bytes | `d4a05ceb9c9373463019664c484b034838162bad2480ee46a622f9d77a308b0d` |

Release: https://github.com/zikrmediaofficial-Main/Zikr/releases/tag/v1.1.22

Published downloads:
- [Signed APK](https://github.com/zikrmediaofficial-Main/Zikr/releases/download/v1.1.22/zikr-1.1.22.apk)
- [Signed AAB](https://github.com/zikrmediaofficial-Main/Zikr/releases/download/v1.1.22/zikr-1.1.22.aab)
- [sha256sums](https://github.com/zikrmediaofficial-Main/Zikr/releases/download/v1.1.22/sha256sums)

Verification performed before this table was written: the published APK's own manifest reports `versionCode 76`, `versionName 1.1.22`, `package com.zikr.app`; the certificate in `META-INF/CERT.RSA` hashes to the pinned digest above; `https://zikrmediaofficial.dpdns.org/api/app-version` returns `1.1.22`; and `/api/download/android` returns HTTP 200 with exactly 30,151,201 bytes.

The tag is `v1.1.22` rather than the `android-v1.1.21-new-identity` form used for the previous release on purpose: the in-app updater parses the served version string by splitting on dots and dashes, and `android-v1.1.21-new-identity` parses to `0.0.1`, so installed 1.1.21 phones were never offered an update. `v1.1.22` parses to `[1,1,22]` against an installed `[1,1,21]`, so the update is offered.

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
