import assert from "node:assert/strict";
import { resolveAndroidApkDownloadUrl } from "../../src/features/releases/android-download-url";

const productionOrigin = "https://zikrmediaofficial.vercel.app";

assert.equal(
  resolveAndroidApkDownloadUrl("/api/download/android", productionOrigin),
  "https://zikrmediaofficial.vercel.app/api/download/android",
  "the native browser must receive an absolute APK URL",
);

assert.equal(
  resolveAndroidApkDownloadUrl(
    "https://zikrmediaofficial.vercel.app/api/download/android",
    productionOrigin,
  ),
  "https://zikrmediaofficial.vercel.app/api/download/android",
  "an absolute same-origin download URL remains valid",
);

assert.equal(
  resolveAndroidApkDownloadUrl(
    "/api/download/android?source=update",
    productionOrigin,
  ),
  "https://zikrmediaofficial.vercel.app/api/download/android?source=update",
  "safe query parameters may be preserved",
);

assert.throws(
  () => resolveAndroidApkDownloadUrl("//attacker.example/api/download/android", productionOrigin),
  /app origin/i,
  "cross-origin APK URLs must be rejected",
);

assert.throws(
  () => resolveAndroidApkDownloadUrl("/api/app-version", productionOrigin),
  /download path/i,
  "only the official APK download endpoint may be opened",
);

assert.throws(
  () => resolveAndroidApkDownloadUrl("http://zikrmediaofficial.vercel.app/api/download/android", productionOrigin),
  /app origin/i,
  "insecure alternate-origin protocol must be rejected",
);

assert.equal(
  resolveAndroidApkDownloadUrl("/api/download/android", "http://localhost:3000"),
  "http://localhost:3000/api/download/android",
  "local development over localhost remains supported",
);

console.log("Android update download URL contract checks passed.");

import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const updaterJava = readFileSync("android/app/src/main/java/com/zikr/app/ZikrUpdaterPlugin.java", "utf8");
const mainActivity = readFileSync("android/app/src/main/java/com/zikr/app/MainActivity.java", "utf8");
const manifest = readFileSync("android/app/src/main/AndroidManifest.xml", "utf8");
const checker = stripComments(readFileSync("src/components/layout/app-update-checker.tsx", "utf8"));

assert.ok(mainActivity.includes("registerPlugin(ZikrUpdaterPlugin.class)"), "the in-app updater plugin must be registered");
assert.ok(manifest.includes("android.permission.REQUEST_INSTALL_PACKAGES"), "in-app install needs the install-packages permission");
assert.ok(updaterJava.includes('startsWith("https://")'), "the updater must only download over HTTPS");
assert.ok(updaterJava.includes("application/vnd.android.package-archive") && updaterJava.includes("FileProvider"), "the updater must hand the APK to the system installer through the FileProvider");
assert.ok(checker.includes("ZikrUpdater") && checker.includes("openExternalUrl"), "the banner must use the in-app updater and keep the browser download as fallback");
assert.ok(checker.includes("resolveAndroidApkDownloadUrl"), "the update URL must stay validated to the app origin");

const releasePage = stripComments(readFileSync("src/app/(ar)/admin/release/page.tsx", "utf8"));
const releaseManagerSource = stripComments(readFileSync("src/features/releases/services/github-release-manager.ts", "utf8"));
const releaseActionsSource = stripComments(readFileSync("src/app/(ar)/admin/release/actions.ts", "utf8"));
const platformSource = stripComments(readFileSync("src/features/admin/services/platform.ts", "utf8"));
assert.ok(releaseManagerSource.includes("export async function getAndroidReleaseProgress"), "release status must be derived from GitHub, not only the stored row");
assert.ok(releasePage.includes("getAndroidReleaseProgress") && releasePage.includes("could not close release operation"), "the admin page must close a finished or failed operation row");
assert.ok(releaseActionsSource.includes('progress?.phase === "completed"'), "a published or failed release must not block a new release");
assert.ok(platformSource.includes('run.conclusion === "skipped"'), "skipped workflow runs must not hide the last real run");
