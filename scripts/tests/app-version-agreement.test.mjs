import assert from "node:assert/strict";
import { compareAppVersion } from "../lib/app-version-agreement.mjs";

// The live check is only worth running if it fails on the cases it exists for. Each case below is a
// real shape from 22 December 2026, when the footer advertised 1.1.25 over a download that served
// v1.1.24 and /releases/tags/v1.1.25 was a 404.

assert.equal(
  compareAppVersion({ advertisedTag: "v1.1.24", advertisedVersion: "1.1.24", servedTag: "v1.1.24", downloadStatus: 302 }).verdict,
  "agree",
  "the same release on both surfaces is the only agreeing case",
);

const drifted = compareAppVersion({
  advertisedTag: "v1.1.25",
  advertisedVersion: "1.1.25",
  servedTag: "v1.1.24",
  downloadStatus: 302,
});
assert.equal(drifted.verdict, "disagree", "a badge naming a release the download does not serve must fail the check");
assert.match(drifted.message, /v1\.1\.25/);
assert.match(drifted.message, /v1\.1\.24/);

assert.equal(
  compareAppVersion({ advertisedTag: "v1.1.25", advertisedVersion: "1.1.25", servedTag: null, downloadStatus: 503 }).verdict,
  "disagree",
  "an advertised release nobody can download must fail the check",
);
assert.equal(
  compareAppVersion({ advertisedTag: null, servedTag: "v1.1.24", downloadStatus: 302 }).verdict,
  "disagree",
  "a download with no advertised version must fail the check",
);
assert.equal(
  compareAppVersion({ advertisedTag: "v1.1.24", advertisedVersion: "1.1.25", servedTag: "v1.1.24", downloadStatus: 302 }).verdict,
  "disagree",
  "a payload whose version field disagrees with its own tag must fail the check",
);

// Both surfaces silent is NOT a pass: it is the state production is in today, where the release
// read is failing. The check says so and exits 2, so a green pipeline cannot report agreement it
// never measured.
const silent = compareAppVersion({ advertisedTag: null, servedTag: null, downloadStatus: 503 });
assert.equal(silent.verdict, "unmeasured");
assert.match(silent.message, /not a pass/);
