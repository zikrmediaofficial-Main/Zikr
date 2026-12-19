/**
 * The sitemap floor: which entry set is served, decided from counts alone.
 *
 * The floor is the thing that keeps Google reading a sitemap during the Supabase window from 21
 * December, so it is asserted here rather than trusted: every branch is pinned, including the one that
 * matters most - a live build that comes back short must serve the artefact, not a short list.
 */
import assert from "node:assert/strict";
import { chooseSitemapSource, SITEMAP_FLOOR_RATIO } from "../../src/lib/seo/sitemap-floor";

const BAKED = 3136;
const floor = Math.floor(BAKED * SITEMAP_FLOOR_RATIO);

assert.equal(floor, 2822, "the floor is 90% of the artefact's count, computed here so a change to the ratio is visible");

// A healthy build wins, so unpublishing still removes a page.
assert.equal(
  chooseSitemapSource({ liveCount: BAKED, bakedCount: BAKED }).source,
  "live",
  "a live build equal to the artefact is served",
);
assert.equal(
  chooseSitemapSource({ liveCount: BAKED + 40, bakedCount: BAKED }).source,
  "live",
  "pages published since the bake are served from the live build",
);
assert.equal(
  chooseSitemapSource({ liveCount: floor, bakedCount: BAKED }).source,
  "live",
  "exactly at the floor the live build still wins, so a run of deletions does not flip the route",
);
assert.equal(
  chooseSitemapSource({ liveCount: floor - 1, bakedCount: BAKED }).source,
  "baked",
  "one entry below the floor serves the artefact",
);

// The failure this exists for.
const collapsed = chooseSitemapSource({ liveCount: 12, bakedCount: BAKED });
assert.equal(collapsed.source, "baked", "a restricted database returning 12 entries serves the artefact");
assert.match(collapsed.reason, /below the floor of 2822/, "and the log line names the floor and the artefact's count");
assert.match(collapsed.reason, /returned 12 entries/, "and the count it actually got");

// A build that throws.
assert.equal(chooseSitemapSource({ liveCount: null, bakedCount: BAKED }).source, "baked", "a build that threw serves the artefact");
assert.equal(
  chooseSitemapSource({ liveCount: null, bakedCount: null }).source,
  "none",
  "a build that threw with no artefact has nothing to serve, and says so rather than inventing entries",
);

// Before the first bake lands, the route behaves exactly as it did before this change.
assert.equal(
  chooseSitemapSource({ liveCount: 3136, bakedCount: null }).source,
  "live",
  "no artefact means the live build, unchanged",
);

// A zero-entry artefact is not an artefact: an empty sitemap is worse than none.
assert.equal(
  chooseSitemapSource({ liveCount: 3136, bakedCount: 0 }).source,
  "live",
  "an empty artefact is ignored",
);

console.log("sitemap-floor: ok — every branch of the floor asserted, including the collapse it exists for");
