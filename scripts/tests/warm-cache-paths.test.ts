// Which cacheable paths a deploy warms after the whole-zone purge.
//
// The rule under test is the order, not the list: the allowlist itself lives in
// src/lib/worker-cache-policy.ts and is exercised by the Worker's own tests. What can go wrong
// here is a warm that spends its budget on one family, or one that warms a path the allowlist
// does not admit.
import assert from "node:assert/strict";

import { cacheablePathsFrom, familyOf, orderCacheableRoutes } from "../ci/warm-cache-paths";

// Hubs first, in the policy's own order, before any detail page.
{
  const ordered = orderCacheableRoutes(["/videos/abc", "/quran", "/hadith/bukhari/1", "/hadith/muslim/2"]);
  assert.deepEqual(
    ordered,
    ["/quran", "/hadith/bukhari/1", "/videos/abc", "/hadith/muslim/2"],
    "the hub is first, then one detail page per family in turn",
  );
}

// A path the allowlist does not admit is dropped rather than warmed.
{
  const ordered = orderCacheableRoutes(["/tiyar", "/scholars", "/en/scholars", "/videos/abc"]);
  assert.deepEqual(ordered, ["/videos/abc"], "a path outside the allowlist is never warmed");
}

// The cap must not let one family eat the budget. Round-robin means every family gets the same
// depth, which is roughly the depth a hub links to first.
{
  const hadith = Array.from({ length: 6 }, (_, i) => `/hadith/bukhari/${i + 1}`);
  const library = ["/library/one", "/library/two"];
  const ordered = orderCacheableRoutes([...hadith, ...library]);
  assert.deepEqual(
    ordered.slice(0, 4),
    ["/hadith/bukhari/1", "/library/one", "/hadith/bukhari/2", "/library/two"],
    "two families are warmed one page at a time, not family by family",
  );
  assert.equal(ordered.length, 8, "every admitted path is still in the list");
}

// The English tree is its own family: /en/hadith and /hadith are warmed separately, because they
// are separate pages with separate cache keys.
{
  assert.equal(familyOf("/en/hadith/bukhari/1"), "/en/hadith");
  assert.equal(familyOf("/hadith/bukhari/1"), "/hadith");
  assert.equal(familyOf("/"), "/");
  const ordered = orderCacheableRoutes(["/en/hadith/bukhari/1", "/hadith/bukhari/1"]);
  assert.deepEqual(ordered, ["/en/hadith/bukhari/1", "/hadith/bukhari/1"], "each tree keeps its own entry");
}

// A path listed twice is warmed once: the warm's own retry logic handles the second attempt.
{
  const ordered = orderCacheableRoutes(["/videos/abc", "/videos/abc", "/videos/abc"]);
  assert.deepEqual(ordered, ["/videos/abc"]);
}

// The counts the deploy logs are counted, not assumed.
{
  const { ordered, hubs, detail, families } = cacheablePathsFrom(["/quran", "/videos/abc", "/library/one", "/tiyar"]);
  assert.equal(ordered.length, 3);
  assert.equal(hubs, 1);
  assert.equal(detail, 2);
  assert.equal(families, 2);
}

console.log("warm-cache-paths: ok - hubs first, one detail page per family in turn, nothing outside the allowlist");
