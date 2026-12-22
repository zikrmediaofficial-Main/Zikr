import assert from "node:assert/strict";
import {
  defaultTargetPlatformsFor,
  expandTargetPlatformsForClaim,
  resolveTargetPlatformsForNewRow,
} from "../../src/features/social/services/social-target-platform-defaults";
import { resolveQueueRowFilmFormat } from "../../src/features/social/services/film-format";

// A film reaches YouTube and Facebook together.
assert.deepEqual(defaultTargetPlatformsFor("hadith_video", null), ["youtube", "facebook"]);
assert.deepEqual(defaultTargetPlatformsFor("video", {}), ["youtube", "facebook"]);

// A vertical short reaches the reels surface.
assert.deepEqual(defaultTargetPlatformsFor("short_video", null), ["youtube", "facebook_reels"]);
assert.deepEqual(defaultTargetPlatformsFor("video", { aspectRatio: "9:16" }), ["youtube", "facebook_reels"]);
assert.deepEqual(defaultTargetPlatformsFor("video", { videoFormat: "Short" }), ["youtube", "facebook_reels"]);

// Written rows are not videos and keep their own list.
assert.deepEqual(defaultTargetPlatformsFor("written_post", null), []);

// A new row that asked for nothing gets both platforms.
assert.deepEqual(resolveTargetPlatformsForNewRow("hadith_video", null, null), {
  ok: true,
  platforms: ["youtube", "facebook"],
  defaulted: true,
});

// One platform is refused unless the row carries a written reason.
const refused = resolveTargetPlatformsForNewRow("hadith_video", null, ["youtube"]);
assert.equal(refused.ok, false);
assert.equal(refused.ok === false && refused.reason, "single_platform_requires_justification");
assert.equal(resolveTargetPlatformsForNewRow("hadith_video", { singlePlatformReason: "later" }, ["youtube"]).ok, false);

const justified = resolveTargetPlatformsForNewRow(
  "hadith_video",
  { singlePlatformReason: "Facebook page under review; the episode is already promised on the channel" },
  ["youtube"],
);
assert.deepEqual(justified, { ok: true, platforms: ["youtube"], defaulted: false });

assert.deepEqual(resolveTargetPlatformsForNewRow("hadith_video", null, ["facebook", "youtube"]), {
  ok: true,
  platforms: ["facebook", "youtube"],
  defaulted: false,
});

// Claim time: a legacy single-platform film row is widened and says so.
const widened = expandTargetPlatformsForClaim("hadith_video", null, ["youtube"]);
assert.deepEqual(widened.platforms, ["youtube", "facebook"]);
assert.equal(widened.defaulted, true);

// A justified row is left alone.
const kept = expandTargetPlatformsForClaim(
  "hadith_video",
  { singlePlatformReason: "Rights cleared for the channel only this week" },
  ["youtube"],
);
assert.deepEqual(kept.platforms, ["youtube"]);
assert.equal(kept.defaulted, false);

// An existing pair is untouched.
const pair = expandTargetPlatformsForClaim("hadith_video", null, ["youtube", "facebook"]);
assert.deepEqual(pair.platforms, ["youtube", "facebook"]);
assert.equal(pair.defaulted, false);

// Non-video rows never gain a platform.
const written = expandTargetPlatformsForClaim("written_post", null, ["facebook"]);
assert.deepEqual(written.platforms, ["facebook"]);
assert.equal(written.defaulted, false);

// 21 December: a row narrowed by the YouTube quota policy had youtube merged straight back in by the
// claim-time expansion, and the film published to YouTube twice - once from the row and once from the
// leg the policy had just created. A platform the row deferred is not missing.
{
  const deferred = expandTargetPlatformsForClaim(
    "clay_video",
    { deferredPlatforms: ["youtube"], deferredBy: "youtube-quota-cap" },
    ["facebook_reels"],
    { format: "vertical", formatSource: "manifest" },
  );
  assert.deepEqual(deferred.platforms, ["facebook_reels"], "a deferred platform is not added back");
  assert.deepEqual(deferred.added, [], "nothing was added");
  assert.deepEqual(deferred.suppressed, ["youtube"], "and the suppression is reported");
  assert.equal(deferred.defaulted, false);
}

// The format decides which default the expansion merges, and it is passed in rather than guessed.
{
  const vertical = expandTargetPlatformsForClaim("clay_video", {}, ["facebook_reels"], {
    format: "vertical",
    formatSource: "manifest",
  });
  assert.deepEqual(vertical.platforms, ["facebook_reels", "youtube"], "a vertical film adds youtube, never the page");
  assert.deepEqual(vertical.added, ["youtube"]);
  assert.equal(vertical.formatSource, "manifest");

  const landscape = expandTargetPlatformsForClaim("clay_video", {}, ["youtube"], {
    format: "landscape",
    formatSource: "metadata",
  });
  assert.deepEqual(landscape.platforms, ["youtube", "facebook"], "a landscape film adds the page");
  assert.deepEqual(landscape.added, ["facebook"]);
}

// A row that already names two platforms needs no format at all.
{
  const pair = expandTargetPlatformsForClaim("clay_video", {}, ["youtube", "facebook_reels"]);
  assert.deepEqual(pair.added, []);
  assert.equal(pair.formatSource, null);
}

// A leg is single-platform by design: it carries the platform the budget moved off another row.
{
  const leg = expandTargetPlatformsForClaim("clay_video", { youtubeLegOf: "5c414887-70a5-4532-9f1c-1b533fc20ee8" }, ["youtube"], {
    format: "vertical",
    formatSource: "manifest",
  });
  assert.deepEqual(leg.platforms, ["youtube"], "a leg is not widened");
  assert.deepEqual(leg.added, []);
  assert.equal(leg.defaulted, false);
}

// The format decision is pure: the manifest read is passed in, so it is exercised here without a disk.
{
  const fromMetadata = resolveQueueRowFilmFormat({ videoFormat: "Short" }, () => {
    throw new Error("the metadata settled it, so the manifest must not be read");
  });
  assert.equal(fromMetadata.format, "vertical");
  assert.equal(fromMetadata.source, "metadata");

  const fromManifest = resolveQueueRowFilmFormat(
    { manualEpisodeApproval: { manifestPath: "scripts/clay-series/manifests/episode.json" } },
    () => JSON.stringify({ size: [1080, 1920] }),
  );
  assert.equal(fromManifest.format, "vertical", "a taller manifest is a vertical film");
  assert.equal(fromManifest.source, "manifest");

  const unreadable = resolveQueueRowFilmFormat(
    { manualEpisodeApproval: { manifestPath: "scripts/clay-series/manifests/episode.json" } },
    () => {
      throw new Error("ENOENT: no such file");
    },
  );
  assert.equal(unreadable.format, null, "nothing settled it, so nothing is guessed");
  assert.match(unreadable.reason, /could not be read/);
}

console.log("social-target-platform-defaults: ok");
