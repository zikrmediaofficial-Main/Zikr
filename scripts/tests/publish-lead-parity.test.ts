import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  deriveLeadFromSettingRows,
  derivePublishLead,
  LEAD_MEASUREMENT_WINDOW,
  leadSettingsFromRows,
  measuredRenderP90Seconds,
} from "../../src/features/videos/services/publish-lead";

// The screen and the scheduler must derive one lead from one database. They used to call the same
// function with different inputs - the screen one render per slot and no repair term, the scheduler the
// batch size and the repair delay - so the screen announced a start time 21 minutes after the tick had
// already dispatched. These cases pin the shared derivation and the window it measures over.

const rows = [
  { key: "video_automation_batch_size", value: 10 },
  { key: "video_automation_repair_delay_minutes", value: 11 },
  { key: "video_automation_lead_margin_minutes", value: 10 },
];

// 71 measured renders at a p90 of 64.16s, the production shape on 2026-12-14.
// Eight of seventy-one renders at 64.16s puts the ninth decile there; the rest are 40s.
const durations = Array.from({ length: 71 }, (_, index) => (index >= 63 ? 64_160 : 40_000));

const shared = deriveLeadFromSettingRows({ settings: rows, renderDurationsMs: durations });

assert.equal(shared.measuredP90Seconds, 64.16, "the p90 is read from the queue, in seconds");
assert.deepEqual(leadSettingsFromRows(rows), { batchSize: 10, repairDelayMinutes: 11, marginMinutes: 10 });

const sameArithmetic = derivePublishLead({
  rendersPerSlot: 10,
  renderP90Seconds: 64.16,
  repairDelayMinutes: 11,
  marginMinutes: 10,
});
assert.equal(shared.minutes, sameArithmetic.minutes, "the shared derivation is the plain one with the settings' terms");
assert.equal(shared.minutes, 33, "10 renders at 64s + one repair + the margin rounds up to 33 minutes");

// The regression: the screen's old inputs - one render per slot, no repair delay. Its lead was 13 minutes
// (one render plus the repair term's own render plus the margin) against the tick's 33, so the screen
// announced a start time twenty minutes after the tick had already dispatched.
const oldScreenArithmetic = derivePublishLead({
  rendersPerSlot: 1,
  renderP90Seconds: 64.16,
  repairDelayMinutes: 0,
  marginMinutes: 10,
});
assert.equal(oldScreenArithmetic.minutes, 13);
assert.notEqual(
  shared.minutes,
  oldScreenArithmetic.minutes,
  "if these ever agree the test has stopped describing the defect it exists for",
);

// The window is one constant, so the screen reading 2000 rows for its counts cannot measure a different
// p90 from the scheduler reading 200.
assert.equal(LEAD_MEASUREMENT_WINDOW, 200);
const wide = Array.from({ length: 400 }, (_, index) => (index < 200 ? 50_000 : 900_000));
assert.equal(
  deriveLeadFromSettingRows({ settings: rows, renderDurationsMs: wide }).measuredP90Seconds,
  measuredRenderP90Seconds(wide.slice(0, LEAD_MEASUREMENT_WINDOW)),
  "rows past the window do not move the measurement",
);
assert.equal(
  measuredRenderP90Seconds(wide),
  900,
  "the helper measures exactly what it is given; the window is the caller's, and deriveLeadFromSettingRows applies it",
);

// The index rule, stated once: p90 of ten values is the ninth smallest, not the tenth.
assert.equal(measuredRenderP90Seconds([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((value) => value * 1000)), 9);
assert.equal(measuredRenderP90Seconds([null, 0, undefined, 5000]), 5, "empty and zero durations are not measurements");
assert.equal(measuredRenderP90Seconds([]), 0, "nothing measured is zero, which the caller turns into the stored estimate");

// A quiet queue falls back to the stored estimate before the constant, and says which it used.
const stored = deriveLeadFromSettingRows({
  settings: [...rows, { key: "video_automation_render_p90_seconds", value: 90 }],
  renderDurationsMs: [],
});
assert.equal(stored.measuredP90Seconds, 0);
assert.equal(stored.usedP90Seconds, 90, "the equation prints the seconds the terms were built from");
assert.ok(Math.abs(stored.terms[0].minutes - 15) < 1e-9, "ten renders at the stored 90s is 15 minutes");

// Shape check, named as one: both call sites go through the shared derivation, and neither assembles its
// own inputs for derivePublishLead. This asserts the shape of the call, not the property of the number;
// the property is pinned above.
for (const path of [
  "src/features/admin/video-control/control-centre.ts",
  "scripts/jobs/publish-slot-scheduler.ts",
]) {
  const source = readFileSync(path, "utf8");
  assert.match(source, /deriveLeadFromSettingRows\(/, `${path} must use the shared derivation`);
  assert.doesNotMatch(source, /derivePublishLead\(/, `${path} must not build its own lead inputs`);
}

console.log("publish lead parity: the screen and the scheduler derive one lead from one database");
