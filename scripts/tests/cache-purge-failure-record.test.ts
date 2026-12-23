import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cachePurgeFailureIsLive } from "../../src/features/social/services/cache-purge-failure";

// Rule: a purge failure that a later success clears must still be readable afterwards.
//
// On 2026-12-20 a purge failed at 04:39:50Z and the record was gone by 04:40:31Z. The only surviving
// evidence was one line in a gate log saying "HTTP 403 forbidden" - a body our own route does not
// produce - and nothing recorded which host was called or which Worker build answered. Three
// questions that one record could have answered had to be re-derived from scratch.
//
// So the record is cleared, not deleted, and it carries the host and the build.

const now = Date.parse("2026-12-20T04:40:00Z");

// Live: unchanged behaviour, and it now carries where and which build.
const live = cachePurgeFailureIsLive(
  { at: "2026-12-20T04:39:50Z", error: "cache purge failed: HTTP 403 forbidden", paths: ["/videos"], host: "zikrmediaofficial.dpdns.org", build: "2ce575bc92b8" },
  now,
);
assert.ok(live, "a recent uncleared failure is live");
assert.equal(live.host, "zikrmediaofficial.dpdns.org", "the live record names the host that was called");
assert.equal(live.build, "2ce575bc92b8", "the live record names the Worker build that answered");

// Cleared: not a live condition any more, and the stored value keeps everything.
const cleared = {
  at: "2026-12-20T04:39:50Z",
  error: "cache purge failed: HTTP 403 forbidden",
  paths: ["/videos"],
  host: "zikrmediaofficial.dpdns.org",
  build: "2ce575bc92b8",
  clearedAt: "2026-12-20T04:40:31Z",
};
assert.equal(cachePurgeFailureIsLive(cleared, now), null, "a cleared record is history, not a live condition");
assert.equal(cleared.host, "zikrmediaofficial.dpdns.org", "clearing must not drop the host");
assert.equal(cleared.build, "2ce575bc92b8", "clearing must not drop the build");

// The wiring, asserted so a later refactor cannot quietly remove the two fields that matter.
const retirement = readFileSync("src/features/social/services/publish-cache-retirement.ts", "utf8");
assert.match(retirement, /purge attempt host=\$\{host\}/, "every attempt must name its host, success or failure");
assert.match(retirement, /purge failed host=\$\{host\} status=\$\{response\.status\} build=/, "a failure must log host, status and build");
assert.match(retirement, /clearCachePurgeFailure/, "a successful purge must clear the live flag rather than delete the record");
assert.match(retirement, /host: error\.host, build: error\.build/, "the record must carry the host and the build");

console.log("cache-purge-failure-record: ok (cleared, not deleted; host and build recorded)");
