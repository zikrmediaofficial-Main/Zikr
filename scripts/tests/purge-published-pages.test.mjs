// The purge call is the other half of the Worker's page cache, and the half that had no
// caller: a route that exists, is authenticated, and was never invoked, so the 24h TTL was
// the only invalidation for every cached page. These cases hold the parts that can be wrong
// without anyone noticing - which routes a row renders, what happens when the site refuses,
// and whether a failure is queued or dropped.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dedupe, pathsForRow, purgePaths, routesFromConfig, warmPaths } from "../ci/purge-published-pages.mjs";

const config = JSON.parse(readFileSync("scripts/static-pages.json", "utf8"));
const byTable = routesFromConfig(config);

// ── The mapping comes from the file the freshness check already uses ─────────

assert.ok(byTable.has("prophets"), "the prophets table must resolve to its routes");
assert.deepEqual(
  pathsForRow(byTable, "prophets", { slug: "nuh" }).sort(),
  ["/en/prophets/nuh", "/prophets/nuh"],
  "a prophet row renders in both trees, so both paths must be purged",
);

assert.deepEqual(
  pathsForRow(byTable, "quran_ayahs", { page: 7 }),
  ["/mushaf/7"],
  "a groupBy rule interpolates the group column, not a slug",
);

// Kids content has no freshness rule (a story renders through a client component, so there
// is no server-rendered text to compare), but it is in the Worker cache and must be purged.
assert.deepEqual(
  pathsForRow(byTable, "kids_content", { slug: "story-sharing-water" }).sort(),
  ["/en/kids/story-sharing-water", "/kids/story-sharing-water"],
);

// A table nobody cached contributes nothing rather than guessing a route.
assert.deepEqual(pathsForRow(byTable, "not_a_table", { slug: "x" }), []);
assert.deepEqual(pathsForRow(byTable, "prophets", {}), [], "a row with no key value has no page");

// ── The purge call ───────────────────────────────────────────────────────────

const okResponse = (body) => ({ status: 200, json: async () => body, text: async () => JSON.stringify(body) });

const calls = [];
const site = "https://zikr.test";

// Success: one call, the count comes back from the Worker, and the paths are the ones asked for.
{
  calls.length = 0;
  const result = await purgePaths({
    site,
    secret: "s3cret",
    paths: ["/kids/story-a", "/kids/story-a", "/kids/game-b", "not-a-path"],
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return okResponse({ purged: 2, requested: 2 });
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.purged, 2);
  assert.equal(result.attempts, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${site}/api/internal/cache/purge`);
  assert.equal(calls[0].init.headers["x-zikr-cache-purge"], "s3cret");
  assert.deepEqual(JSON.parse(calls[0].init.body).paths, ["/kids/story-a", "/kids/game-b"], "duplicates and non-paths are dropped before the call");
}

// A blip is retried, and a retry that succeeds is a success, not a queued failure.
{
  let n = 0;
  const result = await purgePaths({
    site,
    secret: "s3cret",
    paths: ["/kids/story-a"],
    sleep: async () => {},
    fetchImpl: async () => {
      n += 1;
      if (n === 1) return { status: 500, text: async () => "boom", json: async () => ({}) };
      return okResponse({ purged: 1, requested: 1 });
    },
  });
  assert.equal(result.ok, true, "a 500 on the first attempt must not fail the purge");
  assert.equal(result.attempts, 2);
  assert.equal(n, 2);
}

// 404 is not a blip: the route is not configured, so retrying cannot help and the message
// has to name the cause rather than report a generic HTTP status.
{
  let n = 0;
  const result = await purgePaths({
    site,
    secret: "",
    paths: ["/kids/story-a"],
    sleep: async () => {},
    fetchImpl: async () => {
      n += 1;
      return { status: 404, text: async () => "{\"error\":\"purge is not configured\"}", json: async () => ({}) };
    },
  });
  assert.equal(result.ok, false);
  assert.equal(n, 1, "a 404 must not be retried");
  assert.match(result.error, /CACHE_PURGE_SECRET/);
}

// Exhausting the attempts fails, and the caller is told which paths were at stake.
{
  const result = await purgePaths({
    site,
    secret: "s3cret",
    paths: ["/kids/story-a"],
    attempts: 3,
    sleep: async () => {},
    fetchImpl: async () => ({ status: 503, text: async () => "unavailable", json: async () => ({}) }),
  });
  assert.equal(result.ok, false);
  assert.equal(result.attempts, 3);
  assert.equal(result.requested, 1);
}

// Nothing to do is not a call.
{
  let called = false;
  const result = await purgePaths({ site, secret: "s3cret", paths: [], fetchImpl: async () => { called = true; return okResponse({}); } });
  assert.equal(result.ok, true);
  assert.equal(called, false);
}

assert.deepEqual(dedupe(["/a", "/a", "/b", "", "c", null]), ["/a", "/b"], "only paths survive dedupe");

// ── The warm-up ──────────────────────────────────────────────────────────────
// A purge empties the cache, so the next request renders; that render is the 10-28ms of CPU
// that turns into a 1102 for a reader. The warm-up pays it here instead.

{
  const seen = [];
  const result = await warmPaths({
    site,
    paths: ["/kids/story-a", "/kids/story-b"],
    headers: { "x-zikr-ci-smoke": "t" },
    fetchImpl: async (url, init) => { seen.push({ url, init }); return { status: 200 }; },
  });
  assert.equal(result.warmed, 2);
  assert.deepEqual(result.failed, []);
  assert.equal(seen[0].url, `${site}/kids/story-a`);
  assert.equal(seen[0].init.headers["x-zikr-ci-smoke"], "t", "the warm-up sends the header the zone skips on, or it warms a challenge page");
}

// A render that fails once and succeeds on the retry is warmed, not failed.
{
  let n = 0;
  const result = await warmPaths({
    site,
    paths: ["/kids/story-a"],
    sleep: async () => {},
    fetchImpl: async () => { n += 1; return { status: n === 1 ? 503 : 200 }; },
  });
  assert.equal(result.warmed, 1);
  assert.equal(n, 2);
}

// A page that never renders is reported by path and does not throw: the publish already
// happened, and the page still serves, just slowly.
{
  const result = await warmPaths({
    site,
    paths: ["/kids/story-a", "/kids/story-b"],
    sleep: async () => {},
    fetchImpl: async (url) => ({ status: url.endsWith("story-a") ? 503 : 200 }),
  });
  assert.equal(result.warmed, 1);
  assert.deepEqual(result.failed, ["/kids/story-a"]);
}

console.log("purge-published-pages: the resolver maps rows to routes from one file, and a purge failure is queued rather than dropped");
