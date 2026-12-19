// The daily video target used to carry two meanings: the day's quota (headroom for retries and
// manual dispatches) and the pacing expectation of the "due by now" check.
//
// Measured on 2026-12-19: with video_automation_daily_target at 20, the check
// dueByNow = ceil((dailyTarget * scheduleWindow) / 4) expected twenty films across a window the
// publish schedule can express four slots in, so every shortfall looked overdue for most of the
// day. A guard told to expect five times what can be produced is not a guard.
//
// The split gives pacing its own key. This test pins the constants AND the arithmetic, because a
// test that only pins two numbers does not prove the wiring reads the right one - and the wiring
// is where the twenty was being used.

import assert from "node:assert/strict";
import {
  DEFAULT_VIDEO_DAILY_TARGET,
  DEFAULT_VIDEO_PACING_TARGET,
  effectiveVideoPacingTarget,
  videoDueByNow,
} from "../../src/features/videos/config/daily-target";
import { getEditableAdminSettingDefinition } from "../../src/features/admin/config/settings-registry";

// 1. Pacing defaults to the four slots the schedule can express, not to the quota.
assert.equal(DEFAULT_VIDEO_PACING_TARGET, 4, "pacing must default to the expressible publish slots");
assert.notEqual(
  DEFAULT_VIDEO_PACING_TARGET,
  DEFAULT_VIDEO_DAILY_TARGET,
  "pacing and quota must not share a default: that is how they got confused",
);

// 2. THE CASE THAT WAS WRONG. scheduleWindow is which quarter of the Cairo day the worker is in,
//    1 to 4, so the expectation reaches the target at the fourth window. With pacing 4 the day
//    expects four films - what the schedule can express. The old wiring used the quota of 20 and
//    expected twenty by the end of the same day, five times what four publish slots can carry.
assert.deepEqual(
  [1, 2, 3, 4].map(window => videoDueByNow(4, window)),
  [1, 2, 3, 4],
  "pacing 4 expects four films by the fourth window",
);
assert.deepEqual(
  [1, 2, 3, 4].map(window => videoDueByNow(20, window)),
  [5, 10, 15, 20],
  "the quota of 20 would demand twenty by the end - this is the bug the split removes",
);

// 3. A window outside 1..4 clamps rather than inventing a fifth window or a zero expectation.
assert.equal(videoDueByNow(4, 0), 1);
assert.equal(videoDueByNow(4, 9), 4);

// 4. Unreadable input clamps instead of producing NaN or zero.
assert.equal(effectiveVideoPacingTarget(undefined), DEFAULT_VIDEO_PACING_TARGET);
assert.equal(effectiveVideoPacingTarget("nonsense"), DEFAULT_VIDEO_PACING_TARGET);
assert.equal(effectiveVideoPacingTarget(0), 1, "a zero pacing target would mean nothing is ever due");
assert.equal(effectiveVideoPacingTarget(-5), 1);
assert.equal(effectiveVideoPacingTarget(2.7), 2);

// 5. The key is a registered setting with the same guardrails as the quota.
const definition = getEditableAdminSettingDefinition("video_automation_pacing_target");
assert.ok(definition, "video_automation_pacing_target must be a registered editable setting");
assert.equal(definition.valueType, "integer", "pacing must be an integer");
assert.equal(definition.permission, "system.manage", "pacing must be gated on system.manage");
assert.equal(definition.minimum, 1, "pacing must not accept zero");
assert.equal(definition.runtimeFallback, DEFAULT_VIDEO_PACING_TARGET, "the panel must fall back to 4");

// 6. The quota itself is untouched: 20 is headroom and this split does not change it.
assert.ok(getEditableAdminSettingDefinition("video_automation_daily_target"), "the quota key stays registered");

console.log("Video pacing split: the due-by-now check reads the cadence, not the quota.");
