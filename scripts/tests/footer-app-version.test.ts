import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// The footer badge says "App version". It was a literal, and the same literal was
// copied into the README, RELEASE_STATUS and the release notes, so a release that
// bumped one place would leave the site advertising an old version.

const root = process.cwd();
const footer = readFileSync(path.join(root, "src/components/layout/footer.tsx"), "utf8");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { version?: string };

assert.match(footer, /import packageJson from "\.\.\/\.\.\/\.\.\/package\.json"/, "the footer reads the version from package.json");
assert.match(footer, /const APP_VERSION = packageJson\.version/, "the badge uses that value");
assert.ok(!/const APP_VERSION = "/.test(footer), "no hardcoded version literal in the footer");

assert.ok(typeof pkg.version === "string" && /^\d+\.\d+\.\d+$/.test(pkg.version), "package.json carries a real version: " + pkg.version);

// The Android release metadata and package.json must agree, or the badge lies.
const readme = readFileSync(path.join(root, "README.md"), "utf8");
const stated = readme.match(/Application version:\s*`([\d.]+)`/);
assert.ok(stated, "README states the application version");
assert.equal(stated[1], pkg.version, "README and package.json agree on the app version");

console.log("footer-app-version: ok — badge follows package.json " + pkg.version);
