// The cache is retired by bumping one row, and the pages that changed are warmed once. These
// cases hold the parts that can be wrong without anyone noticing: which routes a row renders,
// whether a bump that matched nothing is called a success, and whether a warm-up failure is
// reported by path instead of swallowed.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bumpCacheVersion, dedupe, pathsForRow, routesFromConfig, warmPaths } from "../ci/refresh-published-pages.mjs";

const config = JSON.parse(readFileSync("scripts/static-pages.json", "utf8"));
const byTable = routesFromConfig(config);

assert.ok(byTable.has("prophets"));
assert.deepEqual(
  pathsForRow(byTable, "prophets", { slug: "nuh" }).sort(),
  ["/en/prophets/nuh", "/prophets/nuh"],
  "a prophet row renders in both trees",
);
assert.deepEqual(pathsForRow(byTable, "quran_ayahs", { page: 7 }), ["/mushaf/7"], "a groupBy rule interpolates the group column");
assert.deepEqual(
  pathsForRow(byTable, "kids_content", { slug: "story-sharing-water" }).sort(),
  ["/en/kids/story-sharing-water", "/kids/story-sharing-water"],
);
assert.deepEqual(pathsForRow(byTable, "not_a_table", { slug: "x" }), []);
assert.deepEqual(pathsForRow(byTable, "prophets", {}), [], "a row with no key value has no page");
assert.deepEqual(dedupe(["/a", "/a", "/b", "", "c", null]), ["/a", "/b"]);

// ── The bump ─────────────────────────────────────────────────────────────────
{
  const seen = [];
  const version = await bumpCacheVersion({
    supabaseUrl: "https://db.test",
    serviceKey: "svc",
    now: 1765970000000,
    fetchImpl: async (url, init) => {
      seen.push({ url, init });
      return { ok: true, status: 200, json: async () => [{ version: 1765970000000 }] };
    },
  });
  assert.equal(version, "1765970000000");
  assert.equal(seen[0].url, "https://db.test/rest/v1/content_cache_version?id=eq.public-pages");
  assert.equal(seen[0].init.method, "PATCH");
  assert.deepEqual(JSON.parse(seen[0].init.body).version, 1765970000000, "the new value is the clock, so no read-modify-write is needed");
  assert.equal(seen[0].init.headers.apikey, "svc");
}

// A PATCH that matched no row is not a bump. Reporting it as one is a cache that looks like
// it invalidates and does not.
{
  await assert.rejects(
    bumpCacheVersion({ supabaseUrl: "https://db.test", serviceKey: "svc", fetchImpl: async () => ({ ok: true, status: 200, json: async () => [] }) }),
    /matched no row/,
  );
}

{
  await assert.rejects(
    bumpCacheVersion({ supabaseUrl: "https://db.test", serviceKey: "svc", fetchImpl: async () => ({ ok: false, status: 401, text: async () => "denied" }) }),
    /HTTP 401/,
  );
}

// ── The warm-up ──────────────────────────────────────────────────────────────
{
  const seen = [];
  const result = await warmPaths({
    site: "https://zikr.test",
    paths: ["/kids/story-a", "/kids/story-b"],
    headers: { "x-zikr-ci-smoke": "t" },
    fetchImpl: async (url, init) => { seen.push({ url, init }); return { status: 200 }; },
  });
  assert.equal(result.warmed, 2);
  assert.deepEqual(result.failed, []);
  assert.equal(seen[0].url, "https://zikr.test/kids/story-a");
  assert.equal(seen[0].init.headers["x-zikr-ci-smoke"], "t", "without the CI header the warm-up warms a challenge page");
}

{
  let n = 0;
  const result = await warmPaths({
    site: "https://zikr.test",
    paths: ["/kids/story-a"],
    sleep: async () => {},
    fetchImpl: async () => { n += 1; return { status: n === 1 ? 503 : 200 }; },
  });
  assert.equal(result.warmed, 1);
  assert.equal(n, 2, "a render that fails once is retried, not reported as cold");
}

{
  const result = await warmPaths({
    site: "https://zikr.test",
    paths: ["/kids/story-a", "/kids/story-b"],
    sleep: async () => {},
    fetchImpl: async (url) => ({ status: url.endsWith("story-a") ? 503 : 200 }),
  });
  assert.equal(result.warmed, 1);
  assert.deepEqual(result.failed, ["/kids/story-a"], "a page that will not warm is named, not swallowed");
}

// A 403 is a challenge, not a warm. The zone's bot rules answer a scripted client with one, and
// counting it as warmed is how a publish reports "warmed 4 of 4" while every page stays cold.
{
  const result = await warmPaths({
    site: "https://zikr.test",
    paths: ["/kids/story-a", "/kids/story-b"],
    sleep: async () => {},
    fetchImpl: async (url) => ({ status: url.endsWith("story-a") ? 403 : 200 }),
  });
  assert.equal(result.warmed, 1, "a 403 is not a warm");
  assert.deepEqual(result.challenged, ["/kids/story-a"], "the challenged page is named separately from a failed render");
  assert.deepEqual(result.failed, [], "a challenge is not a render failure");
}

// A page that does not exist is not a warm either.
{
  const result = await warmPaths({
    site: "https://zikr.test",
    paths: ["/kids/not-a-page"],
    sleep: async () => {},
    fetchImpl: async () => ({ status: 404 }),
  });
  assert.equal(result.warmed, 0);
  assert.deepEqual(result.failed, ["/kids/not-a-page"]);
}

console.log("refresh-published-pages: one row retires the cache, and the pages that changed are warmed once");

// ── A published video resolves its pages, and the listing is one of them ─────
//
// The failure this holds is silence. On 2026-12-17 the refresh ran, bumped the version and warmed
// 0 of 0 pages for a published film: the map had no entry for `videos`, so the row resolved no
// route and nothing complained. A test that only checked the bump would have passed that night.
// So this asserts the warm list is not empty, that it carries the listing, and that it carries the
// item's own pages - the three things the stale page needed.
{
  const videoPaths = pathsForRow(byTable, "videos", { slug: "zikr-36f8a418" });
  assert.ok(videoPaths.length > 0, "a published video must resolve at least one page to warm");
  assert.deepEqual(
    videoPaths,
    ["/videos", "/en/videos", "/videos/zikr-36f8a418", "/en/videos/zikr-36f8a418"],
    "the listing is what was stale, so it is warmed first, then the item's own two pages",
  );
  assert.deepEqual(pathsForRow(byTable, "videos", {}), [], "a video row with no slug warms nothing rather than the listing alone");
}
