import assert from "node:assert/strict";
import {
  canReserveVideoPublishAt,
  resolveNextVideoPublishAt,
  VIDEO_PUBLISH_SLOTS,
  shouldRebalanceDueVideoRow,
} from "../../src/features/social/services/video-publishing-schedule";

const now = new Date("2026-11-25T03:00:00.000Z"); // 05:00 Cairo
const empty = resolveNextVideoPublishAt({ now, rows: [], targetPlatforms: ["youtube", "facebook_reels"], slots: VIDEO_PUBLISH_SLOTS });
assert.equal(empty, "2026-11-25T04:30:00.000Z", "First daily slot is 6:30 Cairo.");

const occupied = (scheduled_at: string, platforms = ["youtube", "facebook_reels"]) => ({
  id: scheduled_at, status: "queued", target_platforms: platforms, scheduled_at,
  published_at: null, created_at: "2026-11-25T02:00:00.000Z",
});
assert.equal(
  resolveNextVideoPublishAt({ now, rows: [occupied("2026-11-25T04:30:00.000Z")], targetPlatforms: ["youtube", "facebook_reels"], slots: VIDEO_PUBLISH_SLOTS }),
  "2026-11-25T06:00:00.000Z",
  "An occupied first slot should move the post to 8:00 Cairo.",
);
assert.equal(
  resolveNextVideoPublishAt({
    now,
    rows: [
      occupied("2026-11-25T04:30:00.000Z"),
      occupied("2026-11-25T06:00:00.000Z"),
      occupied("2026-11-25T16:00:00.000Z"),
      occupied("2026-11-25T18:00:00.000Z"),
    ],
    targetPlatforms: ["youtube", "facebook_reels"],
    slots: VIDEO_PUBLISH_SLOTS,
  }),
  "2026-11-26T04:30:00.000Z",
  "Four occupied daily slots must roll over to tomorrow.",
);
assert.equal(
  resolveNextVideoPublishAt({
    now,
    rows: [occupied("2026-11-25T04:30:00.000Z", ["facebook_reels"])],
    targetPlatforms: ["youtube"],
    slots: VIDEO_PUBLISH_SLOTS,
  }),
  "2026-11-25T04:30:00.000Z",
  "Platform occupancy must be isolated.",
);
assert.equal(
  resolveNextVideoPublishAt({
    now,
    rows: [{ ...occupied("2026-11-25T04:30:00.000Z"), status: "failed" }],
    targetPlatforms: ["youtube"],
    slots: VIDEO_PUBLISH_SLOTS,
  }),
  "2026-11-25T04:30:00.000Z",
  "Terminal failed rows must not reserve a slot.",
);
assert.deepEqual(VIDEO_PUBLISH_SLOTS, [
  { hour: 6, minute: 30 },
  { hour: 8, minute: 0 },
  { hour: 18, minute: 0 },
  { hour: 20, minute: 0 },
]);
// Manually scheduled video rows still consume the per-platform daily quota,
// even when their timestamps do not match one of the preferred automation slots.
const offSlot = (scheduled_at: string) => ({
  ...occupied(scheduled_at),
  target_platforms: ["youtube", "facebook_reels"],
});
assert.equal(
  resolveNextVideoPublishAt({
    now,
    rows: [
      offSlot("2026-11-25T08:00:00.000Z"), // 10:00 Cairo
      offSlot("2026-11-25T10:30:00.000Z"), // 12:30 Cairo
      offSlot("2026-11-25T14:00:00.000Z"), // 16:00 Cairo
      offSlot("2026-11-25T17:00:00.000Z"), // 19:00 Cairo
    ],
    targetPlatforms: ["youtube", "facebook_reels"],
    slots: VIDEO_PUBLISH_SLOTS,
  }),
  "2026-11-26T04:30:00.000Z",
  "Four off-slot manual videos must still exhaust the per-platform daily quota.",
);
assert.equal(canReserveVideoPublishAt({
  now,
  scheduledAt: "2026-11-25T15:00:00.000Z",
  rows: [],
  targetPlatforms: ["youtube", "facebook_reels"],
  slots: VIDEO_PUBLISH_SLOTS,
}), true, "a future campaign slot may be reserved when daily capacity remains");
assert.equal(canReserveVideoPublishAt({
  now,
  scheduledAt: "2026-11-25T15:00:00.000Z",
  rows: [
    offSlot("2026-11-25T08:00:00.000Z"),
    offSlot("2026-11-25T10:30:00.000Z"),
    offSlot("2026-11-25T14:00:00.000Z"),
    offSlot("2026-11-25T17:00:00.000Z"),
  ],
  targetPlatforms: ["youtube", "facebook_reels"],
  slots: VIDEO_PUBLISH_SLOTS,
}), false, "a campaign slot must not bypass the daily platform quota");
assert.equal(canReserveVideoPublishAt({
  now,
  scheduledAt: "2026-11-25T02:00:00.000Z",
  rows: [],
  targetPlatforms: ["youtube"],
  slots: VIDEO_PUBLISH_SLOTS,
}), false, "a past campaign slot must never become an immediate post");
assert.equal(resolveNextVideoPublishAt({ now, rows: [], targetPlatforms: ["tiktok"], slots: VIDEO_PUBLISH_SLOTS }), null);
const partialYoutubeSuccess = {
  ...occupied("2026-11-24T04:30:00.000Z"),
  status: "partial",
  published_at: "2026-11-25T04:20:00.000Z",
  completed_platforms: ["youtube"],
};
assert.equal(
  resolveNextVideoPublishAt({
    now,
    rows: [partialYoutubeSuccess],
    targetPlatforms: ["facebook_reels"],
    slots: VIDEO_PUBLISH_SLOTS,
  }),
  "2026-11-25T04:30:00.000Z",
  "A confirmed YouTube result must not occupy the Facebook Reels slot for a partially delivered queue item.",
);
assert.equal(
  resolveNextVideoPublishAt({
    now,
    rows: [partialYoutubeSuccess],
    targetPlatforms: ["youtube"],
    slots: VIDEO_PUBLISH_SLOTS,
  }),
  "2026-11-25T06:00:00.000Z",
  "A completed YouTube result must still consume YouTube's daily quota at its confirmed publish time.",
);
assert.equal(canReserveVideoPublishAt({
  now,
  scheduledAt: "2026-11-25T04:30:00.000Z",
  rows: [partialYoutubeSuccess],
  targetPlatforms: ["facebook_reels"],
  slots: VIDEO_PUBLISH_SLOTS,
}), true, "Reels may use an open slot while YouTube's result is already confirmed");
assert.equal(canReserveVideoPublishAt({
  now,
  scheduledAt: "2026-11-25T04:30:00.000Z",
  rows: [partialYoutubeSuccess],
  targetPlatforms: ["youtube"],
  slots: VIDEO_PUBLISH_SLOTS,
}), false, "a confirmed YouTube result must retain its per-platform slot reservation");

const slotNow = new Date("2026-11-27T15:55:00.000Z");
assert.equal(shouldRebalanceDueVideoRow("2026-11-27T16:00:00.000Z", slotNow), false, "a slot that just arrived must be published, not re-slotted");
assert.equal(shouldRebalanceDueVideoRow("2026-11-28T06:00:00.000Z", slotNow), false, "future slots are untouched");
assert.equal(shouldRebalanceDueVideoRow("2026-11-27T05:00:00.000Z", slotNow), true, "rows overdue past the claim grace are re-slotted");
assert.equal(shouldRebalanceDueVideoRow(null, slotNow), true, "rows without a slot are slotted");

console.log("Cairo video publishing schedule tests passed.");
