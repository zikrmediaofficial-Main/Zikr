/**
 * The schedule is the table, and the four seeded rows decide exactly what the constant decided.
 *
 * Before this change resolveNextVideoPublishAt and canReserveVideoPublishAt closed over
 * VIDEO_PUBLISH_SLOTS, so the control centre could show an empty schedule while the publisher used
 * four times nobody could edit. The slots are a required argument now, loaded from
 * video_publish_slots, and the constant is the seed only.
 *
 * The fixed clocks below are the proof that nothing about the rhythm moved: these are the answers
 * the constant-based functions gave on 2026-12-16, captured before the change, and the seeded rows
 * must reproduce them to the millisecond.
 */
import assert from "node:assert/strict";
import {
  VIDEO_PUBLISH_SLOTS,
  canReserveVideoPublishAt,
  resolveNextVideoPublishAt,
} from "../../src/features/social/services/video-publishing-schedule";
import {
  VideoPublishScheduleUnavailableError,
  loadVideoPublishSlots,
  videoPublishSlotsFromRows,
} from "../../src/features/social/services/video-publish-slots";

// The four rows the migration seeds, as video_publish_slots stores them.
const seededRows = [
  { minute_of_day: 390 },
  { minute_of_day: 480 },
  { minute_of_day: 1080 },
  { minute_of_day: 1200 },
];
const seededSlots = videoPublishSlotsFromRows(seededRows);
assert.deepEqual(
  seededSlots,
  VIDEO_PUBLISH_SLOTS.map((slot) => ({ hour: slot.hour, minute: slot.minute })),
  "the seeded rows must map onto the constant, hour for hour",
);
assert.deepEqual(videoPublishSlotsFromRows([{ minute_of_day: 1200 }, { minute_of_day: 390 }]), [
  { hour: 6, minute: 30 },
  { hour: 20, minute: 0 },
], "rows are ordered by time, whatever order the table returns");

const expected: Array<[string, string | null, boolean]> = [
  ["2026-12-17T06:29:00+02:00", "2026-12-17T06:00:00.000Z", true],
  ["2026-12-17T06:31:00+02:00", "2026-12-17T06:00:00.000Z", true],
  ["2026-12-17T07:59:00+02:00", "2026-12-17T16:00:00.000Z", true],
  ["2026-12-17T18:00:00+02:00", "2026-12-17T18:00:00.000Z", true],
  ["2026-12-17T20:00:00+02:00", "2026-12-18T04:30:00.000Z", true],
  ["2026-12-17T23:59:00+02:00", "2026-12-18T04:30:00.000Z", true],
  ["2026-12-18T00:00:00+02:00", "2026-12-18T04:30:00.000Z", true],
];

for (const [clock, nextAt, reservable] of expected) {
  const now = new Date(clock);
  const fromTable = resolveNextVideoPublishAt({
    now,
    rows: [],
    targetPlatforms: ["youtube", "facebook_reels"],
    slots: seededSlots,
    minimumLeadMinutes: 15,
    searchDays: 60,
  });
  assert.equal(fromTable, nextAt, "next publish time at " + clock + " must be unchanged");
  assert.equal(
    canReserveVideoPublishAt({
      scheduledAt: fromTable ?? clock,
      now,
      rows: [],
      targetPlatforms: ["youtube", "facebook_reels"],
      slots: seededSlots,
      minimumLeadMinutes: 15,
    }),
    reservable,
    "reservation at " + clock + " must be unchanged",
  );
}

// No slots means no answer, never a default: a publisher that cannot read its schedule must stop.
assert.equal(
  resolveNextVideoPublishAt({
    now: new Date("2026-12-17T06:29:00+02:00"),
    rows: [],
    targetPlatforms: ["youtube", "facebook_reels"],
    slots: [],
    minimumLeadMinutes: 15,
    searchDays: 60,
  }),
  null,
  "an empty schedule resolves no time rather than inventing one",
);

// The loader reads the table, maps the rows, and throws instead of returning an empty list.
const loaded = await loadVideoPublishSlots(async () => seededRows);
assert.deepEqual(loaded, seededSlots, "the loader returns the seeded schedule");
await assert.rejects(
  loadVideoPublishSlots(async () => []),
  VideoPublishScheduleUnavailableError,
  "an empty table must throw",
);
await assert.rejects(
  loadVideoPublishSlots(async () => { throw new Error("Supabase REST 503"); }),
  /could not be read/,
  "an unreadable table must throw rather than fall back to defaults",
);
console.log("video-publish-slots-actor: ok — 7 clocks unchanged, empty schedule refuses to invent a time");
