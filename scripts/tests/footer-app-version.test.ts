import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// The footer badge says "App version", and what it must say is the version of the artefact the
// download link actually serves.
//
// It used to read package.json, on the reasoning that a literal copied by hand into the README,
// RELEASE_STATUS and the release notes would drift. It drifted anyway, and further: on 22 December
// 2026 the badge said 1.1.25 while /api/download/android redirected to v1.1.24 and
// /releases/tags/v1.1.25 was a 404. package.json describes the source tree; it says nothing about
// which release a visitor would download. So the badge now asks the endpoint the download link
// resolves through, and says it cannot read the version rather than falling back to a different
// fact.

const root = process.cwd();
const footer = readFileSync(path.join(root, "src/components/layout/footer.tsx"), "utf8");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { version?: string };

assert.doesNotMatch(
  footer,
  /from\s+["'][^"']*package\.json["']/,
  "the footer must not read package.json: a source-tree version is not the version of the artefact the download serves",
);
assert.doesNotMatch(footer, /packageJson\.version|const APP_VERSION/, "no version constant may be printed as the app version");
assert.doesNotMatch(footer, /const APP_VERSION = "/, "no hardcoded version literal in the footer");

assert.match(footer, /\/api\/app-version/, "the badge asks the endpoint the download link resolves through");
assert.match(footer, /readAdvertisedAppVersion\(/, "the badge reads the release payload through one shared reader");
assert.match(footer, /appVersionLabel\(/, "the badge text comes from one shared label function");

// The source tree still carries a version, and the README still states it. Those two describe the
// build and must keep agreeing with each other; neither is what the badge shows.
assert.ok(typeof pkg.version === "string" && /^\d+\.\d+\.\d+$/.test(pkg.version), "package.json carries a real version: " + pkg.version);
const readme = readFileSync(path.join(root, "README.md"), "utf8");
const stated = readme.match(/Application version:\s*`([\d.]+)`/);
assert.ok(stated, "README states the application version");
assert.equal(stated[1], pkg.version, "README and package.json agree on the source tree's version");

console.log("footer-app-version: ok — the badge follows the served release, not package.json " + pkg.version);
