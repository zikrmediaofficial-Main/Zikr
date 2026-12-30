/**
 * The panel's ceiling must be the worker's ceiling.
 *
 * The studio printed `video_automation_daily_target` and nothing else, so on 2026-12-22 it said 20
 * while the factory could express 4 publish moments and produced 3. The cap is now shown beside the
 * target, and this file holds it to the schedule: the programme moments come from the day grid, which
 * the worker seeds from and the migrations describe, so the shared module reads that table and this
 * test fails the moment the two disagree.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  FRIDAY_PROGRAMME_PUBLISH_MOMENTS,
  PROGRAMME_PUBLISH_MOMENTS,
  publisherPublishMoments,
  resolveVideoDailyCap,
  targetExceedsCap,
} from "../../src/features/videos/services/video-daily-cap";
import { gridMinutesForWeekday } from "../../src/features/videos/services/video-day-grid";

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");

/** The grid's minutes for one weekday, as the [hour, minute] pairs this module speaks. */
function gridMoments(weekday: number): [number, number][] {
  return gridMinutesForWeekday(weekday).map((minute) => [Math.floor(minute / 60), minute % 60] as [number, number]);
}

test("the programme moments are the grid's programme moments", () => {
  // The worker's two arrays became the grid on 2026-12-30, so the copy in this module has to be the
  // grid's own answer. Monday stands for every day that is not Friday; the grid gives them all the
  // same times, and that is asserted here rather than assumed.
  for (const weekday of [0, 1, 2, 3, 4, 6]) {
    assert.deepEqual(gridMoments(weekday), gridMoments(1), `weekday ${weekday} must publish at the same times as Monday`);
  }
  assert.deepEqual([...PROGRAMME_PUBLISH_MOMENTS].map(([h, m]) => [h, m]), gridMoments(1));
  assert.deepEqual([...FRIDAY_PROGRAMME_PUBLISH_MOMENTS].map(([h, m]) => [h, m]), gridMoments(5));
});

test("the worker's cap is the day the grid names", () => {
  // The worker's own expression, asserted as text because the worker cannot be imported here. It used
  // to be the smaller of two arrays' lengths; the arrays are the grid now, so the count is the day the
  // grid names - five every day, seven on Friday - and the publisher's seed constant is not consulted.
  assert.ok(
    worker.includes("const gridDay = gridForWeekday(cairoWeekdayFor(now));"),
    "the worker must read the day it is seeding from the grid",
  );
  assert.ok(
    worker.includes("const expressiblePublishSlots = gridDay.length;"),
    "the worker's expressible slot count must be the grid's own day length",
  );
  const cap = resolveVideoDailyCap({ publisherMoments: publisherPublishMoments(), target: 20 });
  assert.equal(cap.known, true);
  if (!cap.known) return;
  assert.equal(cap.cap, Math.min(PROGRAMME_PUBLISH_MOMENTS.length, publisherPublishMoments()));
});

test("a target of twenty against four moments is reported as unreachable", () => {
  const cap = resolveVideoDailyCap({ publisherMoments: 4, target: 20 });
  assert.equal(cap.known, true);
  if (!cap.known) return;
  assert.equal(cap.cap, 4);
  assert.equal(targetExceedsCap({ target: 20, cap }), true);
  assert.match(cap.sentenceAr, /الهدف ٢٠/);
  assert.match(cap.sentenceAr, /السقف الفعلي ٤/);
  assert.match(cap.sentenceAr, /فأقلّهما هو السقف/);
});

test("the sentence follows the schedule when it changes", () => {
  const three = resolveVideoDailyCap({ publisherMoments: 3, target: 5 });
  assert.equal(three.known, true);
  if (!three.known) return;
  assert.equal(three.cap, 3);
  assert.match(three.sentenceAr, /٣ مواعيد نشر و٥ مواعيد تشغيل/);
  // More publisher moments than programme moments moves the cap the other way.
  const six = resolveVideoDailyCap({ publisherMoments: 6, target: 5 });
  assert.equal(six.known, true);
  if (!six.known) return;
  assert.equal(six.cap, PROGRAMME_PUBLISH_MOMENTS.length);
});

test("a target under the cap is not called unreachable", () => {
  const cap = resolveVideoDailyCap({ publisherMoments: 4, target: 3 });
  assert.equal(targetExceedsCap({ target: 3, cap }), false);
});

test("an unreadable schedule is unknown, not a number", () => {
  const cap = resolveVideoDailyCap({ publisherMoments: null, target: 20 });
  assert.equal(cap.known, false);
  assert.match(cap.sentenceAr, /غير معروف/);
  assert.equal(targetExceedsCap({ target: 20, cap }), false);
});
