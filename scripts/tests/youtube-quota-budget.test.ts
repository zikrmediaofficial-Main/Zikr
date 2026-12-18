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
  YOUTUBE_PROVIDER_UPLOADS_PER_DAY,
  YOUTUBE_UPLOADS_PER_QUOTA_DAY,
  youtubeQuotaDayStart,
  planYoutubeLegSplit,
  youtubeReceiptTime,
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

// The cap is OURS. The provider's ceiling was measured, not recalled: videos.insert draws on a
// dedicated Video Uploads bucket of 1 unit per call, default 100 uploads a day and 100 a minute
// (YouTube Data API v3, videos.insert, "Quota impact", read 2026-12-18). The first version of this
// module said 1,600 units of the 10,000-unit general quota, which was arithmetic about a different
// quantity.
assert.equal(YOUTUBE_UPLOADS_PER_QUOTA_DAY, 5, "five is our operational cap");
assert.equal(YOUTUBE_PROVIDER_UPLOADS_PER_DAY, 100, "and the provider allows a hundred, so the cap is not its limit");
assert.ok(
  YOUTUBE_UPLOADS_PER_QUOTA_DAY < YOUTUBE_PROVIDER_UPLOADS_PER_DAY,
  "our cap has to sit below the provider ceiling or it is not a cap at all",
);

// The reset boundary, using the two uploads that actually happened on 2026-12-18: الفاتحة at 05:19Z and
// الماعون at 06:16Z. Both are BEFORE the Pacific midnight at 08:00Z, so both belong to the previous
// quota day - the first report counted them as today's spend and was wrong.
const DEC_18_DAY_START = youtubeQuotaDayStart(new Date("2026-12-18T10:00:00Z"));
assert.equal(DEC_18_DAY_START.toISOString(), "2026-12-18T08:00:00.000Z");
assert.equal(
  youtubeReceiptTime({ published_at: "2026-12-18T05:19:00Z" })!.getTime() < DEC_18_DAY_START.getTime(),
  true,
  "the 05:19Z upload belongs to the previous quota day",
);
assert.equal(
  youtubeReceiptTime({ published_at: "2026-12-18T06:16:20Z" })!.getTime() < DEC_18_DAY_START.getTime(),
  true,
  "and so does the 06:16Z upload - today's spend was zero, not two",
);
assert.equal(
  youtubeReceiptTime({ published_at: "2026-12-18T09:00:00Z" })!.getTime() >= DEC_18_DAY_START.getTime(),
  true,
  "an upload after 08:00Z is today's spend",
);

// The receipt the publisher wrote wins over the row's own published_at, because the receipt is when
// YouTube answered and published_at is when we recorded it.
assert.equal(
  youtubeReceiptTime({
    published_at: "2026-12-18T09:30:00Z",
    metadata: { platformResults: { youtube: { ok: true, uploadedAt: "2026-12-18T07:59:59Z" } } },
  })!.toISOString(),
  "2026-12-18T07:59:59.000Z",
  "the receipt time decides which quota day an upload is charged to",
);
assert.equal(
  youtubeReceiptTime({ published_at: null, metadata: {} }),
  null,
  "a row with no receipt and no published_at is not counted at all",
);

// Both directions, because a cap that never refuses is not a cap.
assert.equal(youtubeUploadsRemaining({ used: 0 }), 5, "a fresh quota day has the whole budget");
assert.equal(youtubeUploadsRemaining({ used: 2 }), 3, "two uploads already spent leave three");
assert.equal(youtubeUploadsRemaining({ used: 5 }), 0, "a spent day has nothing left");
assert.equal(youtubeUploadsRemaining({ used: 9 }), 0, "an oversubscribed day never goes negative");
assert.equal(youtubeUploadsRemaining({ used: -3 }), 5, "a corrupt count cannot manufacture budget");
assert.equal(youtubeUploadsRemaining({ used: Number.NaN }), 5, "a missing count is treated as nothing spent");
assert.equal(youtubeUploadsRemaining({ used: 1, cap: 0 }), 0, "a cap of zero refuses everything");

console.log("youtube quota budget: the day boundary follows Pacific midnight, and the cap holds at both ends");

// The split, asserted on the ORIGINAL row. A split that leaves youtube on the original posts the film
// twice the next day, and the new row would look perfectly correct while it happened.
const both = planYoutubeLegSplit({ id: "row-1", target_platforms: ["youtube", "facebook_reels"] });
assert.deepEqual(
  both.remainingTargets,
  ["facebook_reels"],
  "the original row keeps Facebook and LOSES youtube, so nothing re-posts it tomorrow",
);
assert.ok(!both.remainingTargets.includes("youtube"), "youtube is gone from the original, not merely deferred");
assert.equal(both.youtubeOnly, false, "a mixed row keeps its other platform today");

const youtubeOnly = planYoutubeLegSplit({ id: "row-2", target_platforms: ["youtube"] });
assert.deepEqual(youtubeOnly.remainingTargets, [], "a YouTube-only row has nothing left to publish today");
assert.equal(youtubeOnly.youtubeOnly, true, "so the row itself moves to the next quota day rather than being split");

const noTargets = planYoutubeLegSplit({ id: "row-3", target_platforms: null });
assert.equal(noTargets.youtubeOnly, true, "a row with no target list is treated as YouTube-only, not as safe");

console.log("youtube quota budget: the split takes youtube off the original row");
