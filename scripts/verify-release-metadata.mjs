#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";

const failures = [];
const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const fail = (message) => failures.push(message);

const packageJson = (() => {
  try {
    return JSON.parse(read("package.json") || "{}");
  } catch (error) {
    fail(`package.json is not valid JSON: ${error instanceof Error ? error.message : "unknown error"}`);
    return {};
  }
})();

const version = String(packageJson.version || "");
const releaseTag = process.env.RELEASE_TAG || read(".release-tag").trim();
const androidBuild = read("android/app/build.gradle");
const iosProject = read("ios/App/App.xcodeproj/project.pbxproj");
const iosInfoPlist = read("ios/App/App/Info.plist");
const releaseNotes = read(`docs/releases/${version}.md`);
const footerSource = read("src/components/layout/footer.tsx");

const iosMarketingVersions = [...iosProject.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((match) => match[1].trim());
const iosProjectVersions = [...iosProject.matchAll(/CURRENT_PROJECT_VERSION = ([^;]+);/g)].map((match) => match[1].trim());
const iosShortVersion = iosInfoPlist.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/)?.[1];
const iosBundleVersion = iosInfoPlist.match(/<key>CFBundleVersion<\/key>\s*<string>([^<]+)<\/string>/)?.[1];

const androidVariables = read("android/variables.gradle");
const footerVersionLiteral = footerSource.match(/const APP_VERSION = "([^"]+)";/)?.[1];
// The badge names the release the download link serves, so it must not read the source tree's
// version and must not carry a literal. On 22 December 2026 it printed package.json's 1.1.25 over a
// download that served v1.1.24, and /releases/tags/v1.1.25 was a 404 - the "four copies cannot
// disagree" rule held, and the badge was still wrong, because all four copies described the tree.
const footerReadsReleaseEndpoint = /\/api\/app-version/.test(footerSource)
  && /readAdvertisedAppVersion\(/.test(footerSource)
  && /appVersionLabel\(/.test(footerSource);
const footerReadsPackageJson = /import packageJson from "[^"]*package\.json";/.test(footerSource)
  || /packageJson\.version/.test(footerSource);

if (!/^\d+\.\d+\.\d+$/.test(version)) fail("package.json version must be a semantic release version");
if (releaseTag !== `v${version}`) fail(`release tag must be v${version}`);
if (footerVersionLiteral !== undefined) {
  fail(`src/components/layout/footer.tsx must not hardcode APP_VERSION ("${footerVersionLiteral}"); the badge reads package.json so four copies cannot disagree`);
}
if (footerReadsPackageJson) {
  fail("src/components/layout/footer.tsx must not read package.json: the badge shows the release the download serves, and a source-tree version is not that release");
}
if (!footerReadsReleaseEndpoint) {
  fail("src/components/layout/footer.tsx must ask /api/app-version and read it through readAdvertisedAppVersion/appVersionLabel, so the badge cannot name a release the download does not serve");
}

if (releaseNotes) {
  const releaseHeadings = [...releaseNotes.matchAll(/^# ZIKR Android v(\d+\.\d+\.\d+)\s*$/gm)].map((match) => match[1]);
  if (releaseHeadings.length !== 1 || releaseHeadings[0] !== version) {
    fail(`docs/releases/${version}.md must contain exactly one matching ZIKR Android release heading`);
  }
}

const androidVersion = androidBuild.match(/versionName\s+"([^"]+)"/)?.[1];
const androidCode = androidBuild.match(/versionCode\s+(\d+)/)?.[1];
const androidAppId = androidBuild.match(/applicationId\s+"([^"]+)"/)?.[1];
const androidTargetSdk = androidVariables.match(/targetSdkVersion\s*=\s*(\d+)/)?.[1];

if (androidVersion !== version) fail(`android/app/build.gradle versionName must be ${version}`);
if (!androidCode) fail("Android versionCode is missing");
if (androidAppId !== "com.zikr.app") fail("applicationId must remain com.zikr.app");
if (androidTargetSdk !== "36") fail("targetSdk must remain 36 for the current release baseline");

if (!iosMarketingVersions.length || iosMarketingVersions.some((value) => value !== version)) {
  fail(`iOS MARKETING_VERSION must match package.json version ${version}`);
}
if (!iosProjectVersions.length || iosProjectVersions.some((value) => value !== androidCode)) {
  fail(`iOS CURRENT_PROJECT_VERSION must match versionCode ${androidCode}`);
}
if (iosShortVersion !== version) fail(`iOS CFBundleShortVersionString must be ${version}`);
if (iosBundleVersion !== androidCode) fail(`iOS CFBundleVersion must be ${androidCode}`);

const capacitor = (() => {
  try {
    return JSON.parse(read("capacitor.config.json") || "{}");
  } catch {
    fail("capacitor.config.json is not valid JSON");
    return {};
  }
})();
if (capacitor.appId !== "com.zikr.app") fail("capacitor.config.json appId must be com.zikr.app");
// The canonical origin lives in src/lib/site.ts and nowhere else. Pinning a literal copy here
// is how the native shell was left loading the retired vercel.app host after the Cloudflare
// move: the app opened a domain that no longer resolves while the site itself was fine.
const canonicalOrigin = (() => {
  const source = read("src/lib/site.ts");
  const match = source.match(/CUSTOM_DOMAIN_URL\s*=\s*"([^"]+)"/);
  return match ? match[1] : null;
})();
if (!canonicalOrigin) fail("src/lib/site.ts must declare CUSTOM_DOMAIN_URL");
// The native app no longer loads the site: it ships its own screens and data
// pack, so a server.url is now the failure rather than the requirement.
else if (capacitor.server?.url) {
  fail("capacitor.config.json must not set server.url; the app ships its own bundle in mobile-shell");
}

if (failures.length) {
  console.error("RELEASE_METADATA_VALIDATION_FAILED");
  for (const failure of failures) console.error(`❌ ${failure}`);
  process.exit(1);
}

console.log(`✅ Release metadata aligned: v${version}, code ${androidCode}, target SDK ${androidTargetSdk}, app ${androidAppId}`);
