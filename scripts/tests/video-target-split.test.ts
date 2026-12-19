// The daily video target carried three meanings in one number: the day's quota (headroom for
// retries and manual dispatches), the pacing expectation of the "due by now" check, and - through
// a formula - how many kids films are planned each day.
//
// The consequence was measured on 2026-12-19: with the target at 20, the pacing check asked for
// twenty films across a window the schedule can express four slots in, so a shortfall looked
// overdue for most of the day; and lowering the target to 4 silently cut the kids slate from three
// films to one. Neither was a decision anybody made.
//
// This pins the split: three settings, three meanings, and defaults that reproduce what the system
// was always meant to do.

import assert from "node:assert/strict";
import {
  DEFAULT_VIDEO_DAILY_TARGET,
  DEFAULT_VIDEO_KIDS_DAILY_SLOTS,
  DEFAULT_VIDEO_PACING_TARGET,
  effectiveVideoKidsDailySlots,
  effectiveVideoPacingTarget,
} from "../../src/features/videos/config/daily-target";
import { getEditableAdminSettingDefinition } from "../../src/features/admin/config/settings-registry";

// 1. The pacing target defaults to the four slots the schedule can express, not to the quota.
assert.equal(DEFAULT_VIDEO_PACING_TARGET, 4, "pacing must default to the expressible publish slots");
assert.notEqual(
  DEFAULT_VIDEO_PACING_TARGET,
  DEFAULT_VIDEO_DAILY_TARGET,
  "pacing and quota must not share a default: that is how they got confused",
);

// 2. Kids slots are their own number, and the default is what the old formula produced at a
//    daily target of 20 - so the split changes nothing on day one.
assert.equal(DEFAULT_VIDEO_KIDS_DAILY_SLOTS, 3, "kids slots must default to what the formula gave at 20");

// 3. Both are clamped, and an unreadable value falls back rather than becoming NaN or zero.
assert.equal(effectiveVideoPacingTarget(undefined), DEFAULT_VIDEO_PACING_TARGET);
assert.equal(effectiveVideoPacingTarget("nonsense"), DEFAULT_VIDEO_PACING_TARGET);
assert.equal(effectiveVideoPacingTarget(0), 1, "a zero pacing target would mean nothing is ever due");
assert.equal(effectiveVideoPacingTarget(-5), 1);
assert.equal(effectiveVideoPacingTarget(2.7), 2);
assert.equal(effectiveVideoKidsDailySlots(undefined), DEFAULT_VIDEO_KIDS_DAILY_SLOTS);
assert.equal(effectiveVideoKidsDailySlots(0), 1);

// 4. Both are registry settings with the same guardrails as the quota: editable, integer,
//    permission-gated, and with a fallback the panel can show.
for (const key of ["video_automation_pacing_target", "video_automation_kids_daily_slots"]) {
  const definition = getEditableAdminSettingDefinition(key);
  assert.ok(definition, `${key} must be a registered editable setting`);
  assert.equal(definition.valueType, "integer", `${key} must be an integer`);
  assert.equal(definition.permission, "system.manage", `${key} must be gated on system.manage`);
  assert.ok(definition.minimum === 1, `${key} must not accept zero`);
  assert.ok(typeof definition.runtimeFallback === "number", `${key} must carry a runtime fallback`);
}

// 5. The quota itself is untouched: 20 is headroom, and this split does not change it.
assert.equal(
  getEditableAdminSettingDefinition("video_automation_daily_target")?.maximum,
  50,
  "the quota ceiling stays as it was",
);

console.log("Video target split: quota, pacing and kids slots are three settings with three meanings.");
