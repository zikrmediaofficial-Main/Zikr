import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { appVersionLabel, readAdvertisedAppVersion, versionOfTag } from "../../src/lib/app-release";

// The badge on every page used to print package.json's version while the download link served a
// different release: on 22 December 2026 the footer said 1.1.25, /api/download/android redirected to
// v1.1.24, and /releases/tags/v1.1.25 was a 404. These assertions are about the two things that let
// that happen - a badge fed from the source tree, and a number nobody compared to an artefact.

const footer = readFileSync("src/components/layout/footer.tsx", "utf8");

assert.doesNotMatch(
  footer,
  /from\s+["'][^"']*package\.json["']/,
  "the footer must not read package.json: a source-tree version is not the version of the artefact the download serves",
);
assert.doesNotMatch(footer, /packageJson\.version|APP_VERSION/, "no version constant may be printed as the app version");
assert.match(
  footer,
  /readAdvertisedAppVersion\(/,
  "the badge must read the release payload through readAdvertisedAppVersion",
);
assert.match(footer, /appVersionLabel\(/, "the badge text must come from appVersionLabel");
assert.match(
  footer,
  /\/api\/app-version/,
  "the badge must ask the same endpoint the download link resolves through",
);

// The endpoint the badge asks and the endpoint the download redirects through must resolve their
// release the same way, or the badge can be right about a release the download never serves.
const appVersionRoute = readFileSync("src/app/api/app-version/route.ts", "utf8");
const downloadRoute = readFileSync("src/app/api/download/android/route.ts", "utf8");
for (const [name, source] of [
  ["/api/app-version", appVersionRoute],
  ["/api/download/android", downloadRoute],
] as const) {
  assert.match(
    source,
    /getSelectedAndroidReleaseWithFallback\(/,
    `${name} must resolve its release through the one selector, so the advertised version and the served artefact cannot come from two different releases`,
  );
}

assert.equal(versionOfTag("v1.1.24"), "1.1.24");
assert.equal(versionOfTag("1.1.24"), "1.1.24");

// A good payload is shown as the artefact's own version.
assert.deepEqual(readAdvertisedAppVersion({ version: "1.1.24", tag: "v1.1.24", publishedAt: "2026-12-18T00:00:00Z" }), {
  kind: "version",
  version: "1.1.24",
  tag: "v1.1.24",
  publishedAt: "2026-12-18T00:00:00Z",
});

// THE GUARD-PROOF. The two cases that produced the defect must be refused rather than displayed:
// a payload that disagrees with itself, and an endpoint that answered with an error. If either of
// these starts returning a version, the badge is once again free to advertise something that is not
// what the link serves.
const disagreeing = readAdvertisedAppVersion({ version: "1.1.25", tag: "v1.1.24" });
assert.equal(disagreeing.kind, "unavailable", "a payload whose version disagrees with its own tag must not be shown");
assert.equal(appVersionLabel(disagreeing, false), "غير متاح");

const failed = readAdvertisedAppVersion({ error: "تعذر التحقق من أحدث إصدار حاليًا." });
assert.equal(failed.kind, "unavailable", "a failed lookup must say unavailable, never a version");
assert.equal(appVersionLabel(failed, true), "unavailable");

const empty = readAdvertisedAppVersion({ version: null, tag: null });
assert.equal(empty.kind, "unavailable");

// Nothing at all - the request never landed - is the same answer, not a fallback.
assert.equal(readAdvertisedAppVersion(null).kind, "unavailable");

// The unavailable label must never contain a digit: a number in that string would mean a version
// came from somewhere other than the release payload.
for (const payload of [disagreeing, failed, empty, readAdvertisedAppVersion(null)]) {
  assert.doesNotMatch(appVersionLabel(payload, true), /\d/, "an unavailable badge must not print a version");
  assert.doesNotMatch(appVersionLabel(payload, false), /\d/, "an unavailable badge must not print a version");
}
