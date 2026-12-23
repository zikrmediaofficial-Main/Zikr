import assert from "node:assert/strict";
import {
  cachePurgeFailureIsLive,
  CACHE_PURGE_FAILURE_WINDOW_MS,
} from "../../src/features/social/services/cache-purge-failure";
import { reportCachePurgeFailure, CACHE_PURGE_TITLE_PREFIX } from "../../scripts/jobs/publish-stall-guard";

/**
 * A purge that failed after a publish has to land where a person sees it.
 *
 * The purge runs after the film is already on the channel, so it must not throw - a throw hands the
 * queue row back for a second publish, which is the one thing forbidden outright. The record plus
 * this named condition is what makes the failure visible instead of a line in a log at 5am.
 */

const NOW = Date.parse("2026-12-20T03:00:00Z");

/**
 * The guard prints its failure line with an `::error::` prefix, because that is how GitHub turns it
 * into an annotation on a real run. In a test that prefix is a defect: the check passes, and the
 * annotation still lands red on every pull request that runs the suite. On 2026-12-20 that cost two
 * wrong diagnoses - a 403 fixture was read as a live production failure twice. The streams are
 * captured here, and what was written is asserted at the end, so the behaviour is still checked
 * without putting a red annotation on a green check.
 */
const printed: string[] = [];
const realLog = console.log;
const realError = console.error;
console.log = (...args: unknown[]) => { printed.push(args.map(String).join(" ")); };
console.error = (...args: unknown[]) => { printed.push(args.map(String).join(" ")); };


// 1. A recent failure is live, with its paths and error intact.
{
  const live = cachePurgeFailureIsLive(
    { at: "2026-12-20T02:30:00Z", paths: ["/videos", "/en/videos"], error: "cache purge failed: HTTP 403 forbidden" },
    NOW,
  );
  assert.ok(live, "a failure from half an hour ago is live");
  assert.equal(live.error, "cache purge failed: HTTP 403 forbidden");
  assert.deepEqual(live.paths, ["/videos", "/en/videos"]);
}

// 2. An old failure is history, not a condition that fires forever.
{
  const old = new Date(NOW - CACHE_PURGE_FAILURE_WINDOW_MS - 60_000).toISOString();
  assert.equal(cachePurgeFailureIsLive({ at: old, paths: [], error: "x" }, NOW), null);
}

// 3. An unreadable timestamp is unknown, not recent.
{
  assert.equal(cachePurgeFailureIsLive({ at: "not a date", paths: [], error: "x" }, NOW), null);
  assert.equal(cachePurgeFailureIsLive(null, NOW), null);
  assert.equal(cachePurgeFailureIsLive({ paths: [] }, NOW), null);
}

// 4. A live failure opens its own issue, and says it is not a publishing stall.
{
  const calls: string[] = [];
  const result = await reportCachePurgeFailure(NOW, {
    read: async () => ({ at: "2026-12-20T02:30:00Z", paths: ["/videos"], error: "cache purge failed: HTTP 403 forbidden" }),
    openOrUpdate: async (title, body, prefix) => {
      calls.push(`open:${prefix}:${title}`);
      assert.match(body, /not a publishing stall/i, "the issue must say it is not a stall");
      assert.match(body, /HTTP 403/);
      return "issue: opened #1";
    },
    close: async () => "issue: none open",
  });
  assert.equal(result, "issue: opened #1");
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes(CACHE_PURGE_TITLE_PREFIX));
}

// 5. A cleared record closes the issue rather than leaving it open for ever.
{
  let closed = "";
  const result = await reportCachePurgeFailure(NOW, {
    read: async () => ({ at: "2026-12-01T00:00:00Z", paths: [], error: "old" }),
    openOrUpdate: async () => "should not open",
    close: async (comment, prefix) => {
      closed = prefix;
      return "issue: closed #1";
    },
  });
  assert.equal(result, "issue: closed #1");
  assert.equal(closed, CACHE_PURGE_TITLE_PREFIX);
}

// 6. An unreadable record is an unknown, and an unknown is never reported as a pass.
{
  const result = await reportCachePurgeFailure(NOW, {
    read: async () => {
      throw new Error("This operation was aborted");
    },
    openOrUpdate: async () => "should not open",
    close: async () => "should not close",
  });
  assert.match(result, /record unreadable/);
}

console.log("Cache purge failure visibility passed: live failures open a named issue, cleared ones close it, unreadable is unknown.");

console.log = realLog;
console.error = realError;
assert.ok(
  printed.some((line) => line.startsWith("::warning::") && /cache purge failed/.test(line)),
  "the guard must still announce the failure at warning level, so a real run surfaces it; the test only keeps that line out of its own output",
);
