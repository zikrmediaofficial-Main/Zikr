# ZIKR mobile runtime

This repository keeps one Next.js codebase for the website, and the native app is its own product beside it. The APK no longer loads the website: `mobile-shell/` is a self-contained app (its own screens, navigation, type scale and spacing) and `scripts/build-app-pack.mjs` writes the library it reads into `mobile-shell/data/` at build time, so the app opens and reads with no network and no dependency on the site. The canonical web deployment stays `https://zikrmediaofficial.dpdns.org`, and the app keeps a link host for app links and OAuth, but it never fetches a page from it to render.

## Advertising policy

The native Android/iOS application is ad-free. Google Funding Choices, Google Tag Manager, and AdSense ad slots are loaded
only in the website runtime and are not requested by Capacitor. The app keeps
offline caching, Quran/audio storage, prayer notifications, authentication,
and other native capabilities.

## Required store values

- Android package: `com.zikr.app`
- iOS bundle id: `com.zikr.app`
- Minimum iOS version: `15.0` (aligned with Capacitor 7 support)
- App name: `ZIKR | ذِكرٌ`
- Custom scheme redirect: `com.zikr.app://auth/callback`
- HTTPS redirect: `https://zikrmediaofficial.dpdns.org/auth/callback`
- Associated domain / app link host: `zikrmediaofficial.dpdns.org`

## Supabase / Google OAuth redirect URLs

Add all URLs below in Supabase Auth URL configuration and Google OAuth clients:

```text
https://zikrmediaofficial.dpdns.org/auth/callback
com.zikr.app://auth/callback
```

## Native capability checklist

Capacitor configuration enables splash screen, status bar, keyboard, local notifications, push notification presentation, app links, universal links, deep links, camera, filesystem, share, network, preferences-backed local settings, haptics and background-task extension points. The current release does not expose a biometric UI or install a biometric plugin, and it does not request Face ID permission. The iOS plist intentionally omits `NSFaceIDUsageDescription` until a supported native biometric feature is implemented and reviewed; the old `@capacitor-community/biometric-auth` reference was removed because that package is not published under that name.

Prayer and Quran reminders use the bundled `adhan.wav` notification sound on iOS; salawat reminders use the bundled `salawat.wav` sound. iOS notifications deliberately use these app-bundled WAV assets even when a remote or MP3 audio choice is selected, because notification sounds must be packaged in a supported native format. Android uses the selected bundled native sound where available (including the MP3 fallback). Android notification channel IDs are versioned from the selected audio key (`zikr-audio-…-v2`), created for prayer/Quran/salawat, and refreshed before reminders are rescheduled after an audio-setting change; users may need to enable sound for the new channel in Android settings. The salawat clip says `صل على سيدنا محمد` and is generated locally for this application. The short clips are also available under `public/audio` for foreground playback and offline PWA use.

## Dependency installation

The root `package.json` includes the Capacitor 7 runtime/platform/plugin packages and the CLI pinned in `mobile/capacitor-dependencies.json`. The current CLI is `7.4.3`, aligned with the Capacitor 7 native runtime; keep all Capacitor versions on the supported 7.x line and change them only as a controlled migration. Run `pnpm install --frozen-lockfile` before syncing native projects.

## Build sequence

The Capacitor CLI requires `webDir` to contain a root `index.html`, and `mobile-shell/` is exactly that: the app itself, not a fallback. `capacitor.config.json` sets `webDir` to it and deliberately sets no `server.url`, because pointing a WebView at production is what made the app a copy of the site. Do not point `webDir` at `.next`, which is a server build output rather than a Capacitor web-asset bundle.

The data pack is generated, not committed: run `node scripts/build-app-pack.mjs` (or `pnpm app:pack`) before `cap sync`, which the Android release workflow already does.

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm exec cap sync android
pnpm exec cap sync ios
pnpm exec cap open android
pnpm exec cap open ios
```

Provision release signing in Android Studio / Xcode; do not commit keystores, provisioning profiles, or App Store Connect API keys.
