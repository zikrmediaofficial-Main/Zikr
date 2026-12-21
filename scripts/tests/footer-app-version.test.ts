import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// The footer badge says "App version", and a visitor reads it as "the version I get if I
// tap Download". It used to be read from package.json, which is the version the source
// claims: on 21 December that was 1.1.25 while the newest published APK release was
// v1.1.24 (18 December), so the badge named a build nobody could download on every route.
//
// The rule this test holds is one direction only: the published version may lag the source
// version (that is normal between a bump and a signed build) but must never lead it,
// because leading is the same lie in the other direction. It also pins that both badges
// read the published constant rather than package.json, so a refactor cannot quietly put
// the source version back on the page.

const root = process.cwd();
const footer = readFileSync(path.join(root, "src/components/layout/footer.tsx"), "utf8");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { version?: string };

const published = footer.match(/const PUBLISHED_APK_VERSION = "(\d+\.\d+\.\d+)";/);
assert.ok(published, "the footer states a published APK version as a literal");
const publishedVersion = published[1];

assert.ok(
  !/APP_VERSION = packageJson\.version/.test(footer),
  "the badge is not read from package.json: that is the version the source claims, not the one a visitor can download",
);
assert.ok(
  !/\{APP_VERSION\}/.test(footer),
  "no badge still renders the source version",
);

const publishedUses = footer.match(/\{PUBLISHED_APK_VERSION\}/g) ?? [];
assert.equal(publishedUses.length, 2, "both badges - the in-app footer and the site footer - state the published version");

assert.ok(typeof pkg.version === "string" && /^\d+\.\d+\.\d+$/.test(pkg.version), "package.json carries a real version: " + pkg.version);

const rank = (v: string) => v.split(".").map((part) => Number(part));
const [pubMajor, pubMinor, pubPatch] = rank(publishedVersion);
const [srcMajor, srcMinor, srcPatch] = rank(pkg.version);
const publishedAhead =
  pubMajor > srcMajor ||
  (pubMajor === srcMajor && pubMinor > srcMinor) ||
  (pubMajor === srcMajor && pubMinor === srcMinor && pubPatch > srcPatch);
assert.ok(
  !publishedAhead,
  `the footer states ${publishedVersion}, ahead of package.json's ${pkg.version}: a published version cannot be newer than the source version`,
);

// The Android release metadata and package.json must agree, or the source version itself lies.
const readme = readFileSync(path.join(root, "README.md"), "utf8");
const stated = readme.match(/Application version:\s*`([\d.]+)`/);
assert.ok(stated, "README states the application version");
assert.equal(stated[1], pkg.version, "README and package.json agree on the app version");

console.log(
  `footer-app-version: ok — badge states the published APK ${publishedVersion}; source version ${pkg.version}`,
);
