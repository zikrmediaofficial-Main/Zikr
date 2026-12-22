import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { selectAndroidRelease } from "../../src/features/releases/android-release-selection";

const latestStable = { tag_name: "v1.1.15" };
const olderPinned = { tag_name: "v1.1.14" };

assert.equal(
  selectAndroidRelease(latestStable, olderPinned),
  olderPinned,
  "an explicitly pinned older stable release must remain selected to hold rollout",
);
assert.equal(
  selectAndroidRelease(latestStable, null),
  latestStable,
  "automatic mode must continue to select the latest stable release",
);
assert.equal(
  selectAndroidRelease(null, olderPinned),
  olderPinned,
  "a validated pin remains usable when latest-release discovery is unavailable",
);
assert.equal(
  selectAndroidRelease(null, null),
  null,
  "selection must return null when neither a stable release nor a valid pin exists",
);

const service = readFileSync(
  "src/features/releases/services/github-android-release.ts",
  "utf8",
);
assert.match(service, /isSupabaseConfigured\(\)/);
// This used to assert the opposite: that a failed setting read throws "Unable to read Android
// release setting". On 2026-12-22 that throw was what made /api/download/android, /api/app-version
// and /api/download/android/aab answer 503 for every visitor while the APK sat on GitHub, reachable
// the whole time. The rule now runs the other way - the read falls back to the seeded default and
// says so - and the guard follows the rule rather than defending the defect.
assert.doesNotMatch(service, /throw new Error\("Unable to read Android release setting"\)/);
assert.match(service, /resolveAndroidReleaseSetting\(/);
assert.match(service, /android_release pin unreadable, serving auto/);
assert.match(service, /setting\.mode === "pinned" && setting\.releaseTag/);
assert.match(service, /getStableReleaseByTag\(setting\.releaseTag\)/);
assert.match(service, /response\.status === 404/);
assert.match(service, /GitHub Android release lookup failed/);
assert.match(service, /return selectAndroidRelease\(latestStable, pinnedRelease\)/);

for (const path of [
  "src/app/api/app-version/route.ts",
  "src/app/api/download/android/route.ts",
  "src/app/api/download/android/aab/route.ts",
]) {
  const source = readFileSync(path, "utf8");
  assert.match(source, /getSelectedAndroidRelease/);
  // The route resolves through the cached selector, which must itself resolve
  // through the shared selection so an admin pin still decides the release.
  assert.match(source, /await getSelectedAndroidReleaseWithFallback\(\)/);
  assert.doesNotMatch(source, /getLatestStableAndroidRelease/);
}

const releaseCache = readFileSync(
  "src/features/releases/services/android-release-cache.ts",
  "utf8",
);
assert.match(releaseCache, /load: getSelectedAndroidRelease\b/);
assert.match(releaseCache, /serving the last selection/);

console.log("Android release pin selection and metadata/download parity contracts passed.");
