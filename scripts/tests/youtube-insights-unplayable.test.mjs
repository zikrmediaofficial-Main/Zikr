import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const service = readFileSync("src/features/social/services/youtube-post-insights.ts", "utf8");
const metrics = readFileSync("src/features/social/services/youtube-public-metrics.ts", "utf8");
const runner = readFileSync("scripts/run-background-jobs.ts", "utf8");

// The four videos that failed the 16 Dec run answered the watch page with
// "playabilityStatus":{"status":"LOGIN_REQUIRED" - a page that loaded and a video that
// will not play for a signed-out reader. That is a fact about the video, and the run
// must not report it as a provider outage.
assert.match(metrics, /"playabilityStatus":\\\{"status":"\(\[A-Z_\]\+\)"/, "the public page read must capture the player's own verdict");
assert.match(metrics, /LOGIN_REQUIRED/);
assert.match(metrics, /UNPLAYABLE/);
assert.match(metrics, /ERROR/);
assert.match(metrics, /export function isNotPubliclyPlayable/);

// Classified from the response, not from a count.
assert.match(service, /metrics\.views === null && isNotPubliclyPlayable\(metrics\.playability\)/);
assert.match(service, /unavailable: "not-publicly-playable:" \+/);
assert.match(service, /status: "unavailable"/);
assert.match(service, /status: null/);

// The distinction the run depends on: unplayable is not failed.
assert.match(service, /unplayable \+= 1;/);
assert.match(service, /unplayable: number;/);
assert.doesNotMatch(
  service,
  /metrics\.views === null && isNotPubliclyPlayable[\s\S]{0,400}failed \+= 1/,
  "an unavailable video must not also be counted as a provider failure",
);

// A row is still written, so the dashboard cannot show yesterday's count as today's.
assert.match(service, /views: null,[\s\S]{0,120}likes: null,[\s\S]{0,160}unavailable:/);

// All of them at once is a fault, not a quiet night.
assert.match(service, /unplayable === candidates\.length/);
assert.match(service, /all of them is the read/);

// And a real provider failure still fails the run.
assert.match(runner, /if \(insightsFailed > 0\) \{/);

console.log("youtube-insights-unplayable: ok");
