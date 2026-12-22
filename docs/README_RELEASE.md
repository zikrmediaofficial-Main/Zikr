# Bumping a release version

A version number in this project lives in **nine places**, and **three contracts** enforce that
they agree. Read this before changing one of them, because the gate will otherwise tell you the
same thing nine times over four runs.

## The nine places

| where | what |
| --- | --- |
| `package.json` | `version` — the source of truth |
| `.release-tag` | `v<version>` — read by the Android asset publisher, the release manager's prepare path and the CircleCI guard |
| `android/app/build.gradle` | `versionName "<version>"` and `versionCode <n>` |
| `ios/App/App.xcodeproj/project.pbxproj` | `MARKETING_VERSION = <version>;` and `CURRENT_PROJECT_VERSION = <n>;` (two configurations each) |
| `ios/App/App/Info.plist` | `CFBundleShortVersionString` = `<version>`, `CFBundleVersion` = `<n>` |
| `docs/releases/<version>.md` | the candidate's release notes, including `Android version: \`<version>\`` and `Android versionCode: \`<n>\`` |
| `src/components/layout/footer.tsx` | reads `package.json` — never a literal |
| `capacitor.config.json` | `appId` only; no version, and no `server.url` |
| `android/variables.gradle` | `targetSdkVersion` (baseline, not per-release) |

`README.md` states the application version in prose and must agree with `package.json`; its
"Current published Android release" lines describe the last **published** release, not the
candidate, and stay where they are until signed assets are verified.

## The three contracts

- `scripts/tests/release-documentation.test.mjs` — candidate notes exist and declare the version
  and versionCode; gradle agrees; `.release-tag` agrees; README and RELEASE_STATUS describe the
  latest published stable release and link it on the repository this project ships from.
- `scripts/tests/footer-app-version.test.ts` — the footer badge follows `package.json`, and README
  states the same version.
- `scripts/verify-release-metadata.mjs` — Android, both iOS files, the release notes, the footer,
  capacitor config and the SDK baseline all agree.

Every one of those contracts exists because a previous release got it wrong in exactly the way the
next one would: a hardcoded footer badge, a README that advertised a version the build did not
carry, and a native project left a release behind.

## The order that passes first time

1. `package.json` version.
2. `.release-tag`.
3. `android/app/build.gradle` versionName and versionCode.
4. Both iOS files, same two values.
5. `docs/releases/<version>.md` with the metadata block.
6. README's application-version line.

Then run `node scripts/verify-release-metadata.mjs`, `node scripts/tests/release-documentation.test.mjs`
and `npx tsx scripts/tests/footer-app-version.test.ts` before pushing — three commands, one run,
instead of four CI cycles.
