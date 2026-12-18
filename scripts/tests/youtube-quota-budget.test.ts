/**
 * The YouTube upload cap, held at the boundary where it can be tested: the quota day, the remaining
 * budget, and the two directions of the cap.
 *
 * The defect this closes: seven YouTube rows were due in one quota day on 2026-12-18 against two
 * already spent. At 1,600 units an upload and 10,000 units a day, at least one upload was going to fail
 * on quota at its slot - which the owner sees - and the description-repair pass had nothing left to
 * spend. A cap of five is 8,000 units and leaves 2,000 for the reads and the repairs.
 */
import assert from "node:assert/strict";

import {
  YOUTUBE_UPLOADS_PER_QUOTA_DAY,
  youtubeQuotaDayStart,
  youtubeUploadsRemaining,
} from "../../src/features/social/services/youtube-quota-budget";

// The quota day turns over at midnight Pacific, which is 08:00Z in December.
assert.equal(
  youtubeQuotaDayStart(new Date("2026-12-18T08:07:00Z")).toISOString(),
  "2026-12-18T08:00:00.000Z",
  "the quota day starts at midnight Pacific, not at the operator's midnight",
);
assert.equal(
  youtubeQuotaDayStart(new Date("2026-12-18T03:00:00Z")).toISOString(),
  "2026-12-17T08:00:00.000Z",
  "a time before the Pacific midnight still belongs to the previous quota day",
);
assert.equal(
  youtubeQuotaDayStart(new Date("2026-07-01T12:00:00Z")).toISOString(),
  "2026-07-01T07:00:00.000Z",
  "and the boundary follows the zone through daylight saving rather than a fixed offset",
);

assert.equal(YOUTUBE_UPLOADS_PER_QUOTA_DAY, 5, "the cap is five uploads, which is 8,000 of 10,000 units");

// Both directions, because a cap that never refuses is not a cap.
assert.equal(youtubeUploadsRemaining({ used: 0 }), 5, "a fresh quota day has the whole budget");
assert.equal(youtubeUploadsRemaining({ used: 2 }), 3, "two uploads already spent leave three");
assert.equal(youtubeUploadsRemaining({ used: 5 }), 0, "a spent day has nothing left");
assert.equal(youtubeUploadsRemaining({ used: 9 }), 0, "an oversubscribed day never goes negative");
assert.equal(youtubeUploadsRemaining({ used: -3 }), 5, "a corrupt count cannot manufacture budget");
assert.equal(youtubeUploadsRemaining({ used: Number.NaN }), 5, "a missing count is treated as nothing spent");
assert.equal(youtubeUploadsRemaining({ used: 1, cap: 0 }), 0, "a cap of zero refuses everything");

console.log("youtube quota budget: the day boundary follows Pacific midnight, and the cap holds at both ends");
