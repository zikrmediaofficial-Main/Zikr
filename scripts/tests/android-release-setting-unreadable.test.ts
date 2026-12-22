import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { selectAndroidRelease } from "../../src/features/releases/android-release-selection";
import {
  autoReleaseSetting,
  resolveAndroidReleaseSetting,
} from "../../src/features/releases/services/android-release-setting";

/**
 * A download that cannot read its pin is not a download that cannot happen.
 *
 * Measured on production 2026-12-22: /api/download/android answered 503, /api/app-version answered
 * 503, and /api/download/android/aab answered 503, while v1.1.24 sat on GitHub with both assets and
 * was reachable unauthenticated. The chain was the Supabase project answering 402 to the
 * site_settings read, that read throwing by design, and the route's catch turning it into "the app
 * cannot be downloaded".
 *
 * These assertions pin the rule that replaced it: an unreadable row resolves to the seeded default
 * (mode auto, no pin) and says so, the pin still wins whenever it can be read, and the fallback is
 * per read rather than sticky.
 */

// 1. A refused read is the seeded default, and it is flagged rather than silent.
{
  const resolved = resolveAndroidReleaseSetting({
    value: null,
    error: { code: "402", message: "Service for this project is restricted" },
  });
  assert.deepEqual(resolved.setting, { mode: "auto", releaseTag: null }, "an unreadable pin resolves to the seeded default");
  assert.equal(resolved.unreadable, true, "and the caller is told it fell back, so it can log and count it");
}

// 2. A pin that can be read is honoured, exactly as before.
{
  const pinned = { mode: "pinned" as const, releaseTag: "v1.1.22" };
  const resolved = resolveAndroidReleaseSetting({ value: pinned, error: null });
  assert.deepEqual(resolved.setting, pinned, "a readable pin is authoritative, including when it is older");
  assert.equal(resolved.unreadable, false);
}

// 3. A row that says auto, and a row that does not exist, both mean auto.
{
  assert.deepEqual(resolveAndroidReleaseSetting({ value: { mode: "auto" }, error: null }).setting, autoReleaseSetting());
  assert.deepEqual(resolveAndroidReleaseSetting({ value: null, error: null }).setting, autoReleaseSetting());
  assert.deepEqual(resolveAndroidReleaseSetting({}).setting, autoReleaseSetting());
}

// 4. The fallback is per read, not sticky: the next read that succeeds honours the pin again.
{
  const first = resolveAndroidReleaseSetting({ error: { code: "402" } });
  const second = resolveAndroidReleaseSetting({
    value: { mode: "pinned", releaseTag: "v1.1.22" },
    error: null,
  });
  assert.equal(first.unreadable, true);
  assert.equal(second.setting.releaseTag, "v1.1.22", "a later successful read must serve the pin again, or the workaround has become the rule");
  assert.equal(second.unreadable, false);
}

// 5. The composed outcome the route depends on: auto plus a newest-stable release is a release to
//    serve, so the route reaches its 302 rather than its 503. This is the same selection function
//    the service calls, not a reimplementation of it.
{
  const latest = { tag_name: "v1.1.24" };
  const resolved = resolveAndroidReleaseSetting({ error: { code: "402" } });
  const selected = selectAndroidRelease(latest, null);
  assert.equal(resolved.setting.mode, "auto");
  assert.equal(selected?.tag_name, "v1.1.24", "with no readable pin, the newest stable release is what a visitor is given");
}

// 6. The source, because the throw is what made this a 503 rather than a download.
const service = readFileSync("src/features/releases/services/github-android-release.ts", "utf8");
assert.ok(
  !service.includes('throw new Error("Unable to read Android release setting")'),
  "the setting read must not throw: that throw is what turned a refused database read into a broken download",
);
assert.ok(
  service.includes("android_release pin unreadable, serving auto"),
  "the fallback must name the setting and the reason, so the count is answerable from logs",
);
assert.ok(
  service.includes("resolveAndroidReleaseSetting"),
  "the decision must live in the pure resolver the tests drive, not inline in the service",
);

const route = readFileSync("src/app/api/download/android/route.ts", "utf8");
assert.ok(
  route.includes("getSelectedAndroidReleaseWithFallback"),
  "the download must resolve through the fallback, not the raw selector",
);

console.log("android release setting: an unreadable pin serves the seeded default, a readable pin still wins, and the fallback is per read");
